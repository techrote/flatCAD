"""Read actual browser DXF bytes with independent ezdxf, not flatCAD's parser."""
import hashlib
import json
import math
import os
from pathlib import Path
import sys
import ezdxf

def close(a,b,tol=1e-8):
    return abs(float(a)-float(b)) <= tol

def check_circle(e,x,y,r):
    return close(e.dxf.center.x,x) and close(e.dxf.center.y,y) and close(e.dxf.center.z,0) and close(e.dxf.radius,r)

def check_rectangle(e,points):
    return e.closed and set(tuple(map(float,p)) for p in e.get_points("xy")) == set(points)

def inspect(path,key):
    d=ezdxf.readfile(path)
    entities=list(d.modelspace())
    counts={t:sum(e.dxftype()==t for e in entities) for t in sorted({e.dxftype() for e in entities})}
    errors=[]
    if d.units!=4: errors.append("units not mm")
    if key=="circle":
        if counts!={"CIRCLE":1} or not check_circle(entities[0],0,0,10): errors.append("circle geometry")
    elif key=="panel":
        if counts!={"CIRCLE":4,"LWPOLYLINE":2}: errors.append("panel entity counts")
        circles=[e for e in entities if e.dxftype()=="CIRCLE"]
        for x in [-65,65]:
            for y in [-25,25]:
                if not any(check_circle(e,x,y,2) for e in circles): errors.append("missing mount")
        polylines=[e for e in entities if e.dxftype()=="LWPOLYLINE"]
        for w,h in [(75,35),(30,10)]:
            if not any(check_rectangle(e,[(-w,-h),(w,-h),(w,h),(-w,h)]) for e in polylines): errors.append("missing closed rectangle")
    else:
        if counts!={"ARC":4,"LINE":4,"LWPOLYLINE":1}: errors.append("fixture entity counts")
        arcs=[e for e in entities if e.dxftype()=="ARC"]
        for x in [-25,25]:
            for y in [-15,15]:
                start,end=(90,270) if x<0 else (270,90)
                if not any(check_circle(e,x,y,4) and close(e.dxf.start_angle%360,start) and close(e.dxf.end_angle%360,end) for e in arcs): errors.append("missing analytic semicircle")
        lines=[e for e in entities if e.dxftype()=="LINE"]
        for y in [-19,-11,11,19]:
            if not any({tuple(e.dxf.start),tuple(e.dxf.end)}=={(-25,y,0),(25,y,0)} for e in lines): errors.append("missing tangent line")
    return {"units":d.units,"entities":counts,"errors":errors,"file_sha256":hashlib.sha256(path.read_bytes()).hexdigest(),"status":"FAIL" if errors else "PASS"}

root=Path(sys.argv[1] if len(sys.argv)>1 else "test-results")
rows={}
for key in ["circle","panel","fixture"]:
    try:
        paths=list(root.rglob("sketch-"+key+".dxf"))
        if len(paths)!=1: raise ValueError("expected one matching file, found "+str(len(paths)))
        rows[key]=inspect(paths[0],key)
    except Exception as exc: rows[key]={"status":"FAIL","error":str(exc)}
passed=all(r["status"]=="PASS" for r in rows.values())
report={"source":os.environ.get("FLATCAD_SOURCE_SHA","local-unrecorded"),"reader":"ezdxf "+ezdxf.__version__,"rows":rows,"status":"PASS" if passed else "FAIL"}
root.mkdir(parents=True,exist_ok=True)
(root/"independent-dxf-report.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf8")
print(json.dumps(report,indent=2))
sys.exit(0 if passed else 1)
