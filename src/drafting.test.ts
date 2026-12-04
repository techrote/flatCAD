import {describe,it,expect} from "vitest";
import {validateDocument,type ArcProfile} from "./model";
import {arcPoint,hit,isClosed,handles,moveHandle} from "./geometry";
import {tangentArc,editLine} from "./drafting";
import {mirrorProfile} from "./precision";
import {sketchDXF,sketchSVG} from "./sketch-interchange";
import {importSketchDXF} from "./dxf-import";
const doc=validateDocument({schemaVersion:2,name:"draft",units:"mm",profiles:[
  {id:"ref",kind:"path",closed:false,points:[{x:10,y:-5},{x:10,y:5}]},
  {id:"target",kind:"path",closed:false,points:[{x:0,y:0},{x:5,y:0}]}
],features:[]});
const arc:ArcProfile={id:"arc",kind:"arc",x:0,y:0,radius:10,start:350,sweep:40};
describe("analytic open arcs",()=>{
  it("wraparound hit, handles, validation and native DXF/SVG",()=>{
    expect(isClosed(arc)).toBe(false);
    expect(hit(arc,{x:10,y:0},.01)).toBe(true);
    expect(hit(arc,{x:-10,y:0},.01)).toBe(false);
    expect(handles(arc)).toHaveLength(3);
    const edited=moveHandle(arc,1,{x:0,y:10});expect(edited).toMatchObject({sweep:100});
    const d=validateDocument({...doc,profiles:[arc]});
    expect(()=>validateDocument({...d,features:[{id:"f",profileId:"arc",operation:"add",z:0,depth:1}]})).toThrow();
    const imported=importSketchDXF(sketchDXF(d),"arc",()=> "arc");
    expect(imported.profiles).toEqual([arc]);expect(sketchSVG(d)).toContain(" A 10 10 0 0 1 ");
    expect(mirrorProfile(arc,"x",0)).toMatchObject({start:150,sweep:40});
  });
  it("tangent arc preserves endpoint and exact radius",()=>{
    const a=tangentArc(doc.profiles[1],"end",3,90,"a");
    expect(a).toMatchObject({x:5,y:3,radius:3,start:270,sweep:90});
    const start=arcPoint(a,a.start);expect(start.x).toBeCloseTo(5,10);expect(start.y).toBeCloseTo(0,10);
    const end=arcPoint(a,a.start+a.sweep);expect(end.x).toBeCloseTo(8,10);expect(end.y).toBeCloseTo(3,10);
    const right=tangentArc(doc.profiles[1],"end",3,-90,"b");
    expect(right).toMatchObject({x:5,y:-3,start:0,sweep:90});
    expect(()=>tangentArc(doc.profiles[1],"end",0,90,"bad")).toThrow();
  });
});
describe("one-shot analytic line edits",()=>{
  it("extends to finite reference and retains source identity",()=>{
    const d=editLine(doc,["ref","target"],"trim-extend","end");
    expect(d.profiles[1]).toEqual({id:"target",kind:"path",closed:false,points:[{x:0,y:0},{x:10,y:0}]});
    expect(doc.profiles[1]).not.toEqual(d.profiles[1]);
  });
  it("aligns perpendicular and parallel without changing length",()=>{
    const d=editLine(doc,["ref","target"],"parallel","end");
    expect(d.profiles[1]).toMatchObject({points:[{x:0,y:0},{x:0,y:5}]});
    expect(editLine(doc,["ref","target"],"perpendicular","end").profiles[1]).toEqual(doc.profiles[1]);
  });
});
