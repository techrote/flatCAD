import {describe,it,expect} from "vitest";
import {validateDocument} from "./model";
import {sketchDXF} from "./sketch-interchange";
import {importSketchDXF} from "./dxf-import";
const source=validateDocument({schemaVersion:2,name:"source",units:"mm",profiles:[
  {id:"r",kind:"rectangle",x:-10,y:-5,width:20,height:10},
  {id:"c",kind:"circle",x:2,y:0,radius:2},
  {id:"p",kind:"path",points:[{x:20,y:0},{x:21,y:2}],closed:false}
],features:[]});
const alloc=()=>{let i=0;return ()=>"entity_"+ ++i;};
describe("strict DXF planar mm import",()=>{
  it("round trips rectangle, circle and open linear profiles",()=>{
    const doc=importSketchDXF(sketchDXF(source),"readback",alloc());
    expect(doc.profiles).toEqual(source.profiles.map((p,i)=>({...p,id:"entity_"+(i+1)})));
    expect(doc.features).toEqual([]);
  });
  it("refuses non-mm, unsupported curves, nonplanar vectors, bulges, truncated input and duplicate coordinates",()=>{
    const d=sketchDXF(source);
    for(const bad of [d.replace("$INSUNITS\n70\n4","$INSUNITS\n70\n1"),
      d.replace("\nCIRCLE\n","\nELLIPSE\n"),d.replace("\nCIRCLE\n","\nCIRCLE\n210\n1\n"),
      d.replace("\nLWPOLYLINE\n","\nLWPOLYLINE\n42\n0.5\n"),d.replace("0\nEOF\n",""),
      d.replace("\nCIRCLE\n","\nCIRCLE\n10\n2\n")])
      expect(()=>importSketchDXF(bad,"bad",alloc())).toThrow();
  });
});
