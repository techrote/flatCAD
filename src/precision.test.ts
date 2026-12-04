import {describe,it,expect} from "vitest";
import {validateDocument,type CadDocument} from "./model";
import {precisionCopies,plateRegion,checkReference} from "./precision";
import {engineeringSpecimens} from "./specimens";
import {sketchSVG,sketchDXF,dimensionSummary} from "./sketch-interchange";
const base=():CadDocument=>validateDocument({schemaVersion:2,name:"test",units:"mm",profiles:[
  {id:"outer",kind:"rectangle",x:-50,y:-30,width:100,height:60},
  {id:"hole",kind:"circle",x:10,y:0,radius:3},
  {id:"slot",kind:"slot",x1:-20,y1:-10,x2:-10,y2:-10,radius:2}
],features:[]});
const ids=()=>{let i=0;return ()=>"new_"+ ++i;};
describe("bounded precision copies",()=>{
  it("grid preserves original identity, geometry and feature history",()=>{
    const doc=base(),result=precisionCopies(doc,["hole"],{kind:"grid",columns:3,rows:2,dx:8,dy:12},ids());
    expect(result.document.profiles.slice(0,3)).toEqual(doc.profiles);
    expect(result.document.profiles.slice(3)).toEqual([[18,0],[26,0],[10,12],[18,12],[26,12]].map(([x,y],i)=>({id:"new_"+(i+1),kind:"circle",x,y,radius:3})));
    expect(result.document.features).toEqual([]);
  });
  it("radial keeps exact circle radii and original orientation",()=>{
    const p=precisionCopies(base(),["hole"],{kind:"radial",count:4,cx:0,cy:0},ids()).document.profiles.slice(3);
    for(const [i,[x,y]] of [[0,10],[-10,0],[0,-10]].entries()){
      expect(p[i]).toMatchObject({kind:"circle",radius:3});
      if(p[i].kind==="circle"){const q=p[i] as Extract<typeof p[number],{kind:"circle"}>;expect(q.x).toBeCloseTo(x,10);expect(q.y).toBeCloseTo(y,10);}
    }
  });
  it("mirrors rectangle and slot; refuses collapsed offset atomically",()=>{
    const doc=base(),p=precisionCopies(doc,["outer","slot"],{kind:"mirror",axis:"x",at:10},ids()).document.profiles.slice(3);
    expect(p[0]).toMatchObject({x:-30,y:-30,width:100,height:60});
    expect(p[1]).toMatchObject({x1:40,x2:30,y1:-10,y2:-10,radius:2});
    expect(()=>precisionCopies(doc,["hole"],{kind:"offset",distance:-3},ids())).toThrow();
    expect(doc.profiles).toHaveLength(3);
    expect(precisionCopies(doc,["outer"],{kind:"offset",distance:2},ids()).document.profiles.at(-1)).toMatchObject({x:-52,y:-32,width:104,height:64});
  });
  it("rejects invalid and excessive patterns",()=>{
    expect(()=>precisionCopies(base(),["hole"],{kind:"grid",columns:100,rows:100,dx:1,dy:1},ids())).toThrow();
    expect(()=>precisionCopies(base(),["hole"],{kind:"grid",columns:2,rows:1,dx:0,dy:1},ids())).toThrow();
  });
});
describe("conservative first plate region",()=>{
  it("orders outer first regardless of selection, preserves signed depth and analytic reference",()=>{
    const doc=base(),r=plateRegion(doc,["hole","outer"],4,-8,ids());
    expect(r.document.features.map(f=>[f.profileId,f.operation,f.z,f.depth])).toEqual([["outer","add",4,-8],["hole","cut",4,-8]]);
    expect(r.bounds).toEqual([[-50,-30,-4],[50,30,4]]);
    expect(r.volume).toBeCloseTo((6000-9*Math.PI)*8,9);
    expect(()=>checkReference({volumeMm3:r.volume,boundsMm:r.bounds},r.volume,r.bounds)).not.toThrow();
    expect(()=>checkReference({volumeMm3:r.volume+1,boundsMm:r.bounds},r.volume,r.bounds)).toThrow();
    expect(()=>plateRegion(r.document,["outer","hole"],0,1,ids())).toThrow();
  });
  it("refuses unsupported or touching contours",()=>{
    expect(()=>plateRegion(base(),["outer","slot"],0,8,ids())).toThrow();
    const doc=base();doc.profiles.push({id:"touch",kind:"circle",x:47,y:0,radius:3});
    expect(()=>plateRegion(doc,["outer","touch"],0,8,ids())).toThrow();
    doc.profiles.push({id:"overlap",kind:"circle",x:12,y:0,radius:3});
    expect(()=>plateRegion(doc,["outer","hole","overlap"],0,8,ids())).toThrow();
  });
});
describe("specimens and sketch interchange",()=>{
  it("eight independently specified editable documents round-trip natively",()=>{
    const specimens=engineeringSpecimens();expect(specimens).toHaveLength(8);
    for(const s of specimens){expect(validateDocument(JSON.parse(JSON.stringify(s.document)))).toEqual(s.document);expect(s.volume).toBeGreaterThan(0);}
    expect(specimens.find(s=>s.id==="recess")!.volume).toBeCloseTo(52800-200*Math.PI,8);
    expect(specimens.find(s=>s.id==="spacer")!.volume).toBeCloseTo(1946*Math.PI,8);
  });
  it("SVG explicit mm, right-handed y inversion and analytic slot arcs",()=>{
    const svg=sketchSVG(base());expect(svg).toContain('width="102mm"');expect(svg).toContain('height="62mm"');
    expect(svg).toContain('scale(1 -1)');expect(svg).toContain('<circle cx="10" cy="0" r="3"/>');
    expect(svg.match(/ A 2 2 /g)).toHaveLength(2);
    expect(svg).toContain("M -20 -8 L -10 -8 A 2 2 0 0 0 -10 -12");
  });
  it("DXF explicit units, native circles and semicircles",()=>{
    const dxf=sketchDXF(base());
    expect(dxf).toContain("$INSUNITS\n70\n4");
    expect(dxf.match(/\nCIRCLE\n/g)).toHaveLength(1);
    expect(dxf.match(/\nARC\n/g)).toHaveLength(2);
    expect(dxf.match(/\nLINE\n/g)).toHaveLength(2);
    expect(dxf.match(/\nLWPOLYLINE\n/g)).toHaveLength(1);
    expect(dxf).toContain("50\n270\n51\n90");
    expect(JSON.parse(dimensionSummary(base())).units).toBe("mm");
  });
});

describe("region forest",()=>{
  it("accepts disjoint circular holes even when their bounding boxes overlap",()=>{
    const d=validateDocument({schemaVersion:2,name:"diagonal",units:"mm",profiles:[
      {id:"outer",kind:"rectangle",x:-20,y:-20,width:40,height:40},
      {id:"a",kind:"circle",x:0,y:0,radius:5},{id:"b",kind:"circle",x:8,y:8,radius:5}
    ],features:[]});
    const r=plateRegion(d,["b","outer","a"],0,3,ids());
    expect(r.volume).toBeCloseTo((1600-50*Math.PI)*3,8);expect(r.solidCount).toBe(1);
  });
  it("classifies nested islands and disconnected roots independently of selection order",()=>{
    const d=validateDocument({schemaVersion:2,name:"forest",units:"mm",profiles:[
      {id:"outer",kind:"circle",x:0,y:0,radius:20},{id:"hole",kind:"circle",x:0,y:0,radius:10},
      {id:"island",kind:"circle",x:0,y:0,radius:3},{id:"other",kind:"rectangle",x:30,y:-5,width:10,height:10}
    ],features:[]});
    const r=plateRegion(d,["hole","other","outer","island"],0,-2,ids());
    expect(r.document.features.map(f=>[f.profileId,f.operation])).toEqual([["outer","add"],["hole","cut"],["other","add"],["island","add"]]);
    expect(r.solidCount).toBe(3);expect(r.volume).toBeCloseTo(2*(309*Math.PI+100),8);
    expect(r.bounds).toEqual([[-20,-20,-2],[40,20,0]]);
    expect(plateRegion(d,["outer","island","other","hole"],0,-2,ids()).document).toEqual(r.document);
  });
});
