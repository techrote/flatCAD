/** Explicit 2.5D sketch operations; no sampled outlines as solid authority. */
import {validateDocument,newId,type CadDocument,type Profile,type Point2} from "./model";
import {centre,translate,normalizeAngle} from "./geometry";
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
    case "arc":return {...p,...point(p.x,p.y),start:normalizeAngle((axis==="x"?180:0)-p.start-p.sweep)};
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
    case "circle":case "slot":case "arc":return {...p,radius:p.radius+d};
    default:throw new Error("Offset supports rectangles (square corners), circles, slots and arcs only");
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
type Contour=Extract<Profile,{kind:"rectangle"|"circle"}>;
function box(p:Contour):Box{
  return p.kind==="rectangle"?[p.x,p.y,p.x+p.width,p.y+p.height]:[p.x-p.radius,p.y-p.radius,p.x+p.radius,p.y+p.radius];
}
function area(p:Contour):number{return p.kind==="rectangle"?p.width*p.height:Math.PI*p.radius*p.radius;}
function encloses(a:Contour,b:Contour):boolean{
  const x=box(a),y=box(b);
  if(a.kind==="rectangle")return y[0]-x[0]>EPS&&y[1]-x[1]>EPS&&x[2]-y[2]>EPS&&x[3]-y[3]>EPS;
  if(b.kind==="circle")return a.radius-Math.hypot(a.x-b.x,a.y-b.y)-b.radius>EPS;
  return [y[0],y[2]].every(px=>[y[1],y[3]].every(py=>a.radius-Math.hypot(px-a.x,py-a.y)>EPS));
}
function separated(a:Contour,b:Contour):boolean{
  if(a.kind==="circle"&&b.kind==="circle")return Math.hypot(a.x-b.x,a.y-b.y)-a.radius-b.radius>EPS;
  if(a.kind==="rectangle"&&b.kind==="rectangle"){
    const x=box(a),y=box(b);
    return Math.hypot(Math.max(0,x[0]-y[2],y[0]-x[2]),Math.max(0,x[1]-y[3],y[1]-x[3]))>EPS;
  }
  const c=(a.kind==="circle"?a:b) as Extract<Contour,{kind:"circle"}>;
  const r=box((a.kind==="rectangle"?a:b) as Extract<Contour,{kind:"rectangle"}>);
  return Math.hypot(Math.max(0,r[0]-c.x,c.x-r[2]),Math.max(0,r[1]-c.y,c.y-r[3]))-c.radius>EPS;
}
/** First-solid even/odd region forest. Analytic finite-double predicates
 * with an explicit 1e-6 mm exclusion band; not exact arithmetic certification.
 * Nested islands and disjoint components require actual kernel preflight. */
export function plateRegion(doc:CadDocument,ids:readonly string[],z:number,depth:number,
  allocate:()=>string=()=>newId("region")):{document:CadDocument;volume:number;bounds:[[number,number,number],[number,number,number]];solidCount:number}{
  finite(z,depth);if(Math.abs(depth)<EPS)throw new Error("Region depth is too small");
  if(doc.features.length)throw new Error("Plate region is a first-solid operation; start with an unextruded sketch");
  const selected=selectedProfiles(doc,ids);
  if(selected.length<2||selected.length!==new Set(ids).size)throw new Error("Select at least two existing closed contours");
  if(selected.length>100)throw new Error("Region supports at most 100 selected contours");
  if(selected.some(p=>p.kind!=="rectangle"&&p.kind!=="circle"))throw new Error("Region supports rectangle and circle contours only");
  const contours=selected as Contour[];
  if(contours.some(p=>p.kind==="circle"?p.radius<=EPS:p.width<=EPS||p.height<=EPS))
    throw new Error("Contour is too small for region classification");
  for(let i=0;i<contours.length;i++)for(let j=i+1;j<contours.length;j++)
    if(!encloses(contours[i],contours[j])&&!encloses(contours[j],contours[i])&&!separated(contours[i],contours[j]))
      throw new Error("Contours cross, touch or are too close; region is ambiguous");
  const ordered=[...contours].sort((a,b)=>area(b)-area(a)||(a.id<b.id?-1:a.id>b.id?1:0));
  const levels=new Map<string,number>(),roots:Contour[]=[],features:CadDocument["features"]=[];
  let volume=0,solidCount=0;
  for(let i=0;i<ordered.length;i++){
    const q=ordered[i],parent=ordered.slice(0,i).reverse().find(r=>encloses(r,q));
    const level=parent?levels.get(parent.id)!+1:0;levels.set(q.id,level);
    if(!parent)roots.push(q);
    const add=level%2===0;if(add)solidCount++;
    volume+=(add?1:-1)*area(q)*Math.abs(depth);
    features.push({id:allocate(),profileId:q.id,operation:add?"add":"cut",z,depth});
  }
  if(!Number.isFinite(volume)||volume<=0)throw new Error("Invalid region reference volume");
  const boxes=roots.map(box);
  return {document:validateDocument({...doc,features}),volume,solidCount,bounds:[
    [Math.min(...boxes.map(b=>b[0])),Math.min(...boxes.map(b=>b[1])),Math.min(z,z+depth)],
    [Math.max(...boxes.map(b=>b[2])),Math.max(...boxes.map(b=>b[3])),Math.max(z,z+depth)]
  ]};
}
export function checkReference(stats:{volumeMm3:number;boundsMm:number[][];solidCount?:number}|null,volume:number,bounds:number[][],expectedCount?:number):void{
  if(!stats||(expectedCount!==undefined&&stats.solidCount!==expectedCount)||!Number.isFinite(stats.volumeMm3)||Math.abs(stats.volumeMm3-volume)>Math.max(1e-6,Math.abs(volume)*1e-7)||
    bounds.some((p,i)=>p.some((v,j)=>!Number.isFinite(stats.boundsMm[i]?.[j])||Math.abs(stats.boundsMm[i][j]-v)>1e-5)))
    throw new Error("Kernel solid count, volume or bounds disagree with analytic reference; document not committed");
}
