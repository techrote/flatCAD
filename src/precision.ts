/** Explicit 2.5D sketch operations; no sampled outlines as solid authority. */
import {validateDocument,newId,type CadDocument,type Profile,type Point2} from "./model";
import {centre,translate} from "./geometry";
import {selectedProfiles} from "./selection";
export type Pattern = {kind:"grid";columns:number;rows:number;dx:number;dy:number} |
  {kind:"radial";count:number;cx:number;cy:number} |
  {kind:"mirror";axis:"x"|"y";at:number} |
  {kind:"offset";distance:number};
const EPS=1e-6;
function finite(...values:number[]):void {
  if(values.some(v=>!Number.isFinite(v)||Math.abs(v)>1e6))throw new Error("Enter finite millimetre values within model extent");
}
function integer(n:number):void{
  if(!Number.isInteger(n)||n<1||n>100)throw new Error("Pattern count must be an integer from 1 to 100");
}
export function mirrorProfile(p:Profile,axis:"x"|"y",at:number):Profile{
  finite(at);
  // axis denotes the coordinate reflected: x=at or y=at.
  const point=(x:number,y:number):Point2=>axis==="x"?{x:2*at-x,y}:{x,y:2*at-y};
  switch(p.kind){
    case "rectangle":return {...p,...point(p.x+(axis==="x"?p.width:0),p.y+(axis==="y"?p.height:0))};
    case "circle":return {...p,...point(p.x,p.y)};
    case "polygon":return {...p,...point(p.x,p.y),rotation:axis==="x"?180-p.rotation:-p.rotation};
    case "slot":{const a=point(p.x1,p.y1),b=point(p.x2,p.y2);return {...p,x1:a.x,y1:a.y,x2:b.x,y2:b.y};}
    case "path":return {...p,points:p.points.map(q=>point(q.x,q.y))};
  }
}
export function offsetProfile(p:Profile,d:number):Profile{
  finite(d);
  if(Math.abs(d)<EPS)throw new Error("Offset must be nonzero");
  switch(p.kind){
    case "rectangle":return {...p,x:p.x-d,y:p.y-d,width:p.width+2*d,height:p.height+2*d};
    case "circle":case "slot":return {...p,radius:p.radius+d};
    default:throw new Error("Offset supports rectangles (square corners), circles and slots only");
  }
}
/** Copies are independent sketches, not live constraints or cloned solid features. */
export function precisionCopies(doc:CadDocument,ids:readonly string[],op:Pattern,
  allocate:()=>string=()=>newId("precision")):{document:CadDocument;ids:string[]}{
  const sources=selectedProfiles(doc,ids);
  if(!sources.length||sources.length!==new Set(ids).size)throw new Error("Select existing sketch profiles first");
  let copies:Profile[]=[];
  const bounded=(count:number)=>{
    if(count*sources.length>200||doc.profiles.length+count*sources.length>1000)
      throw new Error("At most 200 new profiles per operation and 1000 per document");
  };
  const copy=(p:Profile)=>copies.push({...p,id:allocate()});
  if(op.kind==="grid"){
    integer(op.columns);integer(op.rows);finite(op.dx,op.dy);
    if((op.columns>1&&Math.abs(op.dx)<EPS)||(op.rows>1&&Math.abs(op.dy)<EPS))
      throw new Error("Repeated rows or columns require nonzero pitch");
    const n=op.columns*op.rows-1;if(n<1)throw new Error("Pattern must create at least one copy");bounded(n);
    for(let y=0;y<op.rows;y++)for(let x=0;x<op.columns;x++)if(x||y)
      for(const p of sources)copy(translate(p,x*op.dx,y*op.dy));
  }else if(op.kind==="radial"){
    integer(op.count);finite(op.cx,op.cy);
    if(op.count<2)throw new Error("Circular pattern needs at least two positions");bounded(op.count-1);
    // Rotate positions around the datum but preserve all profile orientations.
    // This intentionally avoids converting rectangles to sampled/rotated paths.
    for(const p of sources){
      const c=centre(p);
      if(Math.hypot(c.x-op.cx,c.y-op.cy)<EPS)throw new Error("A profile centre coincides with the pattern datum");
    }
    for(let i=1;i<op.count;i++){
      const a=2*Math.PI*i/op.count,cos=Math.cos(a),sin=Math.sin(a);
      for(const p of sources){const c=centre(p),x=c.x-op.cx,y=c.y-op.cy;
        copy(translate(p,op.cx+x*cos-y*sin-c.x,op.cy+x*sin+y*cos-c.y));}
    }
  }else{
    bounded(1);
    for(const p of sources)copy(op.kind==="mirror"?mirrorProfile(p,op.axis,op.at):offsetProfile(p,op.distance));
  }
  if(new Set(copies.map(p=>p.id)).size!==copies.length||
    copies.some(p=>doc.features.some(f=>f.id===p.id)))throw new Error("Duplicate copy identity");
  const document=validateDocument({...doc,profiles:[...doc.profiles,...copies]});
  return {document,ids:copies.map(p=>p.id)};
}
type Box=[number,number,number,number];
function simpleBox(p:Profile):Box{
  if(p.kind==="rectangle")return [p.x,p.y,p.x+p.width,p.y+p.height];
  if(p.kind==="circle")return [p.x-p.radius,p.y-p.radius,p.x+p.radius,p.y+p.radius];
  throw new Error("Plate region supports rectangle and circle contours only");
}
function area(p:Profile):number{
  if(p.kind==="rectangle")return p.width*p.height;
  if(p.kind==="circle")return Math.PI*p.radius*p.radius;
  throw new Error("Unsupported contour");
}
/** Deliberately conservative first-solid region, rectangular outer and
 * disjoint rectangular/circular holes. Refuse touching and ambiguous contours.
 * No sampled hit testing, and no cuts to pre-existing unrelated solids. */
export function plateRegion(doc:CadDocument,ids:readonly string[],z:number,depth:number,
  allocate:()=>string=()=>newId("region")):{document:CadDocument;volume:number;bounds:[[number,number,number],[number,number,number]]}{
  finite(z,depth);if(Math.abs(depth)<EPS)throw new Error("Region depth is too small");
  if(doc.features.length)throw new Error("Plate region is a first-solid operation; start with an unextruded sketch");
  const contours=selectedProfiles(doc,ids);
  if(contours.length<2||contours.length!==new Set(ids).size)throw new Error("Select one outer rectangle and at least one hole");
  if(contours.length>100)throw new Error("Region supports at most 100 selected contours");
  const boxes=contours.map(simpleBox);
  const contains=(a:Box,b:Box)=>b[0]-a[0]>EPS&&b[1]-a[1]>EPS&&a[2]-b[2]>EPS&&a[3]-b[3]>EPS;
  const candidates=contours.map((p,i)=>({p,i})).filter(({p,i})=>p.kind==="rectangle"&&boxes.every((b,j)=>i===j||contains(boxes[i],b)));
  if(candidates.length!==1)throw new Error("No unique strictly enclosing rectangle; touching and overlapping contours are not supported");
  const outer=candidates[0],holes=contours.filter((_,i)=>i!==outer.i);
  const hb=holes.map(simpleBox);
  for(let i=0;i<hb.length;i++)for(let j=i+1;j<hb.length;j++){
    const a=hb[i],b=hb[j];
    if(!(b[0]-a[2]>EPS||a[0]-b[2]>EPS||b[1]-a[3]>EPS||a[1]-b[3]>EPS))
      throw new Error("Hole bounding boxes overlap or touch; simplify the selection");
  }
  const ordered=[outer.p,...holes];
  const document=validateDocument({...doc,features:ordered.map((p,i)=>({
    id:allocate(),profileId:p.id,operation:i===0?"add":"cut",z,depth
  }))});
  const b=boxes[outer.i],lo=Math.min(z,z+depth),hi=Math.max(z,z+depth);
  return {document,volume:(area(outer.p)-holes.reduce((n,p)=>n+area(p),0))*Math.abs(depth),
    bounds:[[b[0],b[1],lo],[b[2],b[3],hi]]};
}
export function checkReference(stats:{volumeMm3:number;boundsMm:number[][]}|null,volume:number,bounds:number[][]):void{
  if(!stats||!Number.isFinite(stats.volumeMm3)||Math.abs(stats.volumeMm3-volume)>Math.max(1e-6,Math.abs(volume)*1e-7)||
    bounds.some((p,i)=>p.some((v,j)=>!Number.isFinite(stats.boundsMm[i]?.[j])||Math.abs(stats.boundsMm[i][j]-v)>1e-5)))
    throw new Error("Kernel volume or bounds disagree with analytic reference; document not committed");
}
