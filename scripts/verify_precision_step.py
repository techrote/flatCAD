"""Independent native OCCT STEP reader for flatCAD engineering specimens.
Run against browser-produced STEP files; never import the application reference module.
"""
import hashlib
import json
import math
import os
from pathlib import Path
import sys
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepGProp import BRepGProp
from OCP.BRepBndLib import BRepBndLib
from OCP.Bnd import Bnd_Box
from OCP.GProp import GProp_GProps
from OCP.IFSelect import IFSelect_RetDone
from OCP.STEPControl import STEPControl_Reader
from OCP.TopAbs import TopAbs_SOLID
from OCP.TopExp import TopExp_Explorer

P = math.pi
# Independently expressed dimensions; no app-exported expected values.
GOLD = {
    "panel": (27900-48*P, (-75,-35,0,75,35,3)),
    "pcb": (25200-40.96*P, (-45,-35,0,45,35,4)),
    "fan": (32000-3230.8*P, (-40,-40,0,40,40,5)),
    "bracket": (12000-108*P, (0,0,0,60,60,6)),
    "fixture": (51200-256*P, (-60,-30,0,60,30,8)),
    "recess": (52800-200*P, (-40,-30,0,40,30,12)),
    "vent": (8000-270*P, (-40,-25,0,40,25,2)),
    "spacer": (1946*P, (-15,-15,0,15,15,10)),
    "region-forest": (2*(309*P+100), (-20,-20,-2,40,20,0)),
}
def inspect(path, expected_volume, expected_bounds, expected_count):
    reader = STEPControl_Reader()
    if reader.ReadFile(str(path)) != IFSelect_RetDone:
        raise ValueError("STEP read failed")
    if reader.TransferRoots() < 1:
        raise ValueError("STEP contains no transferable roots")
    shape = reader.OneShape()
    valid = bool(BRepCheck_Analyzer(shape).IsValid())
    explorer = TopExp_Explorer(shape, TopAbs_SOLID)
    count = 0
    while explorer.More():
        count += 1
        explorer.Next()
    props = GProp_GProps()
    BRepGProp.VolumeProperties_s(shape, props)
    volume = props.Mass()
    box = Bnd_Box()
    BRepBndLib.AddOptimal_s(shape, box, False, False)
    bounds = list(box.Get())
    error = abs(volume-expected_volume)
    bounds_error = max(abs(a-b) for a,b in zip(bounds,expected_bounds))
    passed = valid and count == expected_count and math.isfinite(volume) and all(map(math.isfinite,bounds)) and error <= max(1e-5, expected_volume*1e-7) and bounds_error <= 1e-5
    return dict(valid=valid,solid_count=count,expected_solid_count=expected_count,volume=volume,expected_volume=expected_volume,
                volume_error=error,bounds=bounds,expected_bounds=expected_bounds,bounds_error=bounds_error,
                file_sha256=hashlib.sha256(path.read_bytes()).hexdigest(),status="PASS" if passed else "FAIL")

def main():
    root = Path(sys.argv[1] if len(sys.argv)>1 else "test-results")
    report = {"source": os.environ.get("FLATCAD_SOURCE_SHA", "local-unrecorded"),
              "reader": "cadquery-ocp 7.8.1.1.post1", "specimens": {}}
    for name,(volume,bounds) in GOLD.items():
        files = sorted(root.rglob("step-"+name+".step"))
        try:
            if len(files) != 1:
                raise ValueError(f"Expected one matching STEP; found {len(files)}")
            row = inspect(files[0],volume,bounds,3 if name=="region-forest" else 1)
        except Exception as exc:
            row = {"status":"FAIL","error":str(exc)}
        report["specimens"][name] = row
    report["status"] = "PASS" if all(r["status"]=="PASS" for r in report["specimens"].values()) else "FAIL"
    root.mkdir(parents=True,exist_ok=True)
    (root/"independent-step-report.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf8")
    print(json.dumps(report,indent=2))
    return 0 if report["status"]=="PASS" else 1

if __name__ == "__main__":
    raise SystemExit(main())
