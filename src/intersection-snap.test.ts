import {describe,it,expect} from "vitest";
import {IntersectionIndex} from "./intersection-snap";
import type {Profile} from "./model";
describe("local analytic intersection snap",()=>{
  it("finds finite line intersection and respects excluded profiles",()=>{
    const profiles:Profile[]=[
      {id:"a",kind:"path",closed:false,points:[{x:-5,y:0},{x:5,y:0}]},
      {id:"b",kind:"path",closed:false,points:[{x:2,y:-5},{x:2,y:5}]}
    ];
    const index=new IntersectionIndex(profiles);
    expect(index.nearest({x:2.1,y:.1},1)).toEqual({x:2,y:0});
    expect(index.nearest({x:2.1,y:.1},1,["b"])).toBeNull();
  });
  it("does not snap to the excluded part of an analytic arc",()=>{
    const profiles:Profile[]=[
      {id:"a",kind:"arc",x:0,y:0,radius:5,start:270,sweep:180},
      {id:"b",kind:"path",closed:false,points:[{x:-10,y:0},{x:10,y:0}]}
    ];
    const index=new IntersectionIndex(profiles);
    expect(index.nearest({x:5,y:.1},1)).toEqual({x:5,y:0});
    expect(index.nearest({x:-5,y:.1},1)).toBeNull();
  });
  it("finds analytic circle-circle intersection, not polygon samples",()=>{
    const index=new IntersectionIndex([{id:"a",kind:"circle",x:0,y:0,radius:5},{id:"b",kind:"circle",x:6,y:0,radius:5}]);
    expect(index.nearest({x:3.2,y:3.9},1)).toEqual({x:3,y:4});
  });
});
