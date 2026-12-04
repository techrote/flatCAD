/** Exact authored arc scalars and one-shot line alignment/trim.
 * Independent sketch entities; not a persistent constraint graph. */
import {type CadDocument,type Profile,type ArcProfile,type PathProfile,newId,validateDocument} from "./model";
import {normalizeAngle,distance} from "./geometry";
import {documentWithMovedProfiles} from "./selection";
function line(p:Profile|undefined):PathProfile{
  if(!p||p.kind!=="path"||p.closed||p.points.length!==2)throw new Error("Select a standalone two-point line");
  return p;
}
export function tangentArc(source:Profile|undefined,end:"start"|"end",radius:number,turn:number,id=newId("arc")):ArcProfile{
  const l=line(source),a=l.points[end==="end"?0:1],b=l.points[end==="end"?1:0];
  const length=distance(a,b),dx=(b.x-a.x)/length,dy=(b.y-a.y)/length;
  if(!Number.isFinite(radius)||radius<=0||!Number.isFinite(turn)||Math.abs(turn)<=1e-8||Math.abs(turn)>=360-1e-8)
    throw new Error("Enter a positive radius and signed nonzero turn below 360 degrees");
  const sign=Math.sign(turn),x=b.x-sign*dy*radius,y=b.y+sign*dx*radius;
  const start=normalizeAngle(Math.atan2(b.y-y,b.x-x)*180/Math.PI+(turn<0?turn:0));
  return {id,kind:"arc",x,y,radius,start,sweep:Math.abs(turn)};
}
export function editLine(doc:CadDocument,ids:readonly string[],mode:"horizontal"|"vertical"|"parallel"|"perpendicular"|"trim-extend",endpoint:"start"|"end"):CadDocument{
  const needTwo=mode!=="horizontal"&&mode!=="vertical";
  if(ids.length!==(needTwo?2:1))throw new Error(needTwo?"Select the reference line first, then Ctrl-select the target line":"Select one standalone line");
  const target=line(doc.profiles.find(p=>p.id===ids.at(-1))),moving=endpoint==="start"?0:1;
  const anchor=target.points[1-moving],old=target.points[moving],len=distance(anchor,old);
  let v={x:old.x-anchor.x,y:old.y-anchor.y};
  let ref:PathProfile|undefined;
  if(needTwo)ref=line(doc.profiles.find(p=>p.id===ids[0]));
  if(mode==="trim-extend"){
    const q=ref!.points[0],r={x:ref!.points[1].x-q.x,y:ref!.points[1].y-q.y};
    const cross=(a:{x:number;y:number},b:{x:number;y:number})=>a.x*b.y-a.y*b.x;
    const denominator=cross(v,r);
    if(Math.abs(denominator)<=1e-10*len*Math.hypot(r.x,r.y))throw new Error("Parallel or ill-conditioned lines have no unique intersection");
    const diff={x:q.x-anchor.x,y:q.y-anchor.y},t=cross(diff,r)/denominator,u=cross(diff,v)/denominator;
    if(t<=1e-8||u < -1e-10||u>1+1e-10)throw new Error("Intersection is not on the reference segment or lies behind the fixed endpoint");
    v={x:v.x*t,y:v.y*t};
  }else{
    let dx=mode==="horizontal"?1:0,dy=mode==="vertical"?1:0;
    if(ref){dx=ref.points[1].x-ref.points[0].x;dy=ref.points[1].y-ref.points[0].y;
      if(mode==="perpendicular")[dx,dy]=[-dy,dx];}
    const n=Math.hypot(dx,dy),sign=v.x*dx+v.y*dy<0?-1:1;
    v={x:sign*dx*len/n,y:sign*dy*len/n};
  }
  const points=target.points.map((q,i)=>i===moving?{x:anchor.x+v.x,y:anchor.y+v.y}:q);
  return validateDocument(documentWithMovedProfiles(doc,[{...target,points}]));
}
