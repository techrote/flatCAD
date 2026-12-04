/** Local analytic intersections; rendered polylines never define curved geometry. */
import type {ArcProfile,Point2,Profile} from "./model";
import {arcContainsAngle,polygonPoints,outline,distance} from "./geometry";
type Segment={type:"segment";a:Point2;b:Point2;id:string};
type Round={type:"round";x:number;y:number;r:number;arc?:ArcProfile;id:string};
type Curve=Segment|Round;
type Bounded={curve:Curve;bounds:[number,number,number,number]};
const EPS=1e-9;
function curves(p:Profile):Curve[]{
  if(p.kind==="circle"||p.kind==="arc")return [{type:"round",x:p.x,y:p.y,r:p.radius,id:p.id,...(p.kind==="arc"?{arc:p}:{})}];
  if(p.kind==="slot"){
    const dx=p.x2-p.x1,dy=p.y2-p.y1,len=Math.hypot(dx,dy),nx=-dy*p.radius/len,ny=dx*p.radius/len;
    const angle=Math.atan2(dy,dx)*180/Math.PI;
    return [
      {type:"segment",a:{x:p.x1+nx,y:p.y1+ny},b:{x:p.x2+nx,y:p.y2+ny},id:p.id},
      {type:"segment",a:{x:p.x1-nx,y:p.y1-ny},b:{x:p.x2-nx,y:p.y2-ny},id:p.id},
      {type:"round",x:p.x2,y:p.y2,r:p.radius,id:p.id,arc:{kind:"arc",id:p.id,x:p.x2,y:p.y2,radius:p.radius,start:angle-90,sweep:180}},
      {type:"round",x:p.x1,y:p.y1,r:p.radius,id:p.id,arc:{kind:"arc",id:p.id,x:p.x1,y:p.y1,radius:p.radius,start:angle+90,sweep:180}}
    ];
  }
  const pts=p.kind==="polygon"?polygonPoints(p):outline(p),count=p.kind==="path"&&!p.closed?pts.length-1:pts.length;
  return pts.slice(0,count).map((a,i)=>({type:"segment",a,b:pts[(i+1)%pts.length],id:p.id}));
}
function bbox(c:Curve):Bounded["bounds"]{
  return c.type==="round"?[c.x-c.r,c.y-c.r,c.x+c.r,c.y+c.r]:
    [Math.min(c.a.x,c.b.x),Math.min(c.a.y,c.b.y),Math.max(c.a.x,c.b.x),Math.max(c.a.y,c.b.y)];
}
function cross(a:Point2,b:Point2){return a.x*b.y-a.y*b.x;}
function minus(a:Point2,b:Point2):Point2{return {x:a.x-b.x,y:a.y-b.y};}
function accept(c:Round,p:Point2):boolean{return !c.arc||arcContainsAngle(c.arc,Math.atan2(p.y-c.y,p.x-c.x)*180/Math.PI);}
function intersect(a:Curve,b:Curve):Point2[]{
  if(a.type==="segment"&&b.type==="segment"){
    const v=minus(a.b,a.a),w=minus(b.b,b.a),d=minus(b.a,a.a),den=cross(v,w);
    if(Math.abs(den)<=1e-12*Math.hypot(v.x,v.y)*Math.hypot(w.x,w.y))return [];
    const t=cross(d,w)/den,u=cross(d,v)/den;
    return t>=0&&t<=1&&u>=0&&u<=1?[{x:a.a.x+t*v.x,y:a.a.y+t*v.y}]:[];
  }
  if(a.type==="round"&&b.type==="round"){
    const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
    if(d<=EPS||d>a.r+b.r||d<Math.abs(a.r-b.r))return [];
    const x=(a.r*a.r-b.r*b.r+d*d)/(2*d),h2=a.r*a.r-x*x;
    if(h2 < -EPS*Math.max(1,a.r*a.r))return [];
    const h=Math.sqrt(Math.max(0,h2)),ux=dx/d,uy=dy/d;
    return [-1,1].map(s=>({x:a.x+x*ux-s*h*uy,y:a.y+x*uy+s*h*ux})).filter(p=>accept(a,p)&&accept(b,p));
  }
  const s=(a.type==="segment"?a:b) as Segment,c=(a.type==="round"?a:b) as Round;
  const dx=s.b.x-s.a.x,dy=s.b.y-s.a.y,n=Math.hypot(dx,dy);
  if(n<=EPS)return [];
  const ux=dx/n,uy=dy/n,ox=c.x-s.a.x,oy=c.y-s.a.y,mid=ox*ux+oy*uy,perp=ox*uy-oy*ux;
  const h2=c.r*c.r-perp*perp;
  if(h2 < -EPS*Math.max(1,c.r*c.r))return [];
  const h=Math.sqrt(Math.max(0,h2));
  return [mid-h,mid+h].filter(t=>t>=0&&t<=n).map(t=>({x:s.a.x+t*ux,y:s.a.y+t*uy})).filter(p=>accept(c,p));
}
export class IntersectionIndex{
  private list:Bounded[]=[];
  readonly complete:boolean;
  constructor(profiles:readonly Profile[]){
    for(const p of profiles){
      const next=curves(p);
      if(this.list.length+next.length>16000){this.list=[];this.complete=false;return;}
      this.list.push(...next.map(curve=>({curve,bounds:bbox(curve)})));
    }
    this.complete=true;
  }
  nearest(raw:Point2,radius:number,excluded:readonly string[]=[]):Point2|null{
    if(!this.complete)return null;
    const omit=new Set(excluded),local:Curve[]=[];
    for(const item of this.list){
      if(omit.has(item.curve.id))continue;
      const [x,y,X,Y]=item.bounds;
      if(raw.x+radius<x||raw.x-radius>X||raw.y+radius<y||raw.y-radius>Y)continue;
      local.push(item.curve);if(local.length>96)return null;
    }
    let result:Point2|null=null,best=radius;
    for(let i=0;i<local.length;i++)for(let j=i+1;j<local.length;j++){
      if(local[i].id===local[j].id)continue;
      for(const p of intersect(local[i],local[j])){
        const d=distance(p,raw);
        if(Number.isFinite(d)&&d<best){best=d;result=p;}
      }
    }
    return result;
  }
}
