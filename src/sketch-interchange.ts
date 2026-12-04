/** Profile interchange only: not final projected solid or manufacturing contours. */
import {validateDocument,type CadDocument,type Profile,type Point2} from "./model";
import {polygonPoints,arcPoint,arcPoints,normalizeAngle} from "./geometry";
function linePoints(p:Profile):Point2[]{
  if(p.kind==="rectangle")return [{x:p.x,y:p.y},{x:p.x+p.width,y:p.y},{x:p.x+p.width,y:p.y+p.height},{x:p.x,y:p.y+p.height}];
  if(p.kind==="polygon")return polygonPoints(p);
  if(p.kind==="path")return p.points;
  throw new Error("Expected linear profile");
}
function slotGeometry(p:Extract<Profile,{kind:"slot"}>){
  const dx=p.x2-p.x1,dy=p.y2-p.y1,l=Math.hypot(dx,dy);
  const x=-dy/l*p.radius,y=dx/l*p.radius;
  return {a:{x:p.x1+x,y:p.y1+y},b:{x:p.x2+x,y:p.y2+y},c:{x:p.x2-x,y:p.y2-y},d:{x:p.x1-x,y:p.y1-y},
    angle:Math.atan2(dy,dx)*180/Math.PI};
}
export function sketchSVG(source:CadDocument):string{
  const doc=validateDocument(source);
  if(!doc.profiles.length)throw new Error("Draw at least one profile");
  const points:Point2[]=[];
  const xy=(p:Point2)=>p.x+" "+p.y;
  const shapes=doc.profiles.map(p=>{
    if(p.kind==="circle"){
      points.push({x:p.x-p.radius,y:p.y-p.radius},{x:p.x+p.radius,y:p.y+p.radius});
      return '<circle cx="'+p.x+'" cy="'+p.y+'" r="'+p.radius+'"/>';
    }
    if(p.kind==="arc"){
      points.push(...arcPoints(p));
      const a=arcPoint(p,p.start),b=arcPoint(p,p.start+p.sweep);
      return '<path d="M '+xy(a)+' A '+p.radius+' '+p.radius+' 0 '+(p.sweep>180?1:0)+' 1 '+xy(b)+'"/>';
    }
    if(p.kind==="slot"){
      const {a,b,c,d}=slotGeometry(p),r=p.radius;
      for(const q of [{x:p.x1,y:p.y1},{x:p.x2,y:p.y2}])points.push({x:q.x-r,y:q.y-r},{x:q.x+r,y:q.y+r});
      return '<path d="M '+xy(a)+' L '+xy(b)+' A '+r+' '+r+' 0 0 0 '+xy(c)+' L '+xy(d)+' A '+r+' '+r+' 0 0 0 '+xy(a)+' Z"/>';
    }
    const vertices=linePoints(p);points.push(...vertices);
    return '<path d="M '+vertices.map(xy).join(" L ")+(p.kind==="path"&&!p.closed?"":" Z")+'"/>';
  });
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const p of points){minX=Math.min(minX,p.x);minY=Math.min(minY,p.y);maxX=Math.max(maxX,p.x);maxY=Math.max(maxY,p.y);}
  // 1 mm margin ensures even an open horizontal/vertical line has a viewBox.
  const w=maxX-minX+2,h=maxY-minY+2;
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'mm" height="'+h+'mm" viewBox="'+[minX-1,-maxY-1,w,h].join(" ")+'">\n'+
    '<g transform="scale(1 -1)" fill="none" stroke="black" stroke-width="0.1">\n'+shapes.join("\n")+'\n</g>\n</svg>\n';
}
export function sketchDXF(source:CadDocument):string{
  const doc=validateDocument(source);
  if(!doc.profiles.length)throw new Error("Draw at least one profile");
  // R2000 ASCII subset with explicit millimetres; no bulge approximation.
  const rows:(string|number)[]=[0,"SECTION",2,"HEADER",9,"$ACADVER",1,"AC1015",9,"$INSUNITS",70,4,0,"ENDSEC",0,"SECTION",2,"ENTITIES"];
  const line=(a:Point2,b:Point2)=>rows.push(0,"LINE",100,"AcDbEntity",8,"0",100,"AcDbLine",10,a.x,20,a.y,30,0,11,b.x,21,b.y,31,0);
  const norm=(a:number)=>(a%360+360)%360;
  const arc=(x:number,y:number,r:number,start:number,end:number)=>rows.push(0,"ARC",100,"AcDbEntity",8,"0",100,"AcDbCircle",10,x,20,y,30,0,40,r,100,"AcDbArc",50,norm(start),51,norm(end));
  for(const p of doc.profiles){
    if(p.kind==="circle")rows.push(0,"CIRCLE",100,"AcDbEntity",8,"0",100,"AcDbCircle",10,p.x,20,p.y,30,0,40,p.radius);
    else if(p.kind==="arc")arc(p.x,p.y,p.radius,p.start,normalizeAngle(p.start+p.sweep));
    else if(p.kind==="slot"){
      const {a,b,c,d,angle}=slotGeometry(p);
      line(a,b);line(c,d);arc(p.x2,p.y2,p.radius,angle-90,angle+90);arc(p.x1,p.y1,p.radius,angle+90,angle+270);
    }else{
      const pts=linePoints(p),closed=p.kind!=="path"||p.closed;
      rows.push(0,"LWPOLYLINE",100,"AcDbEntity",8,"0",100,"AcDbPolyline",90,pts.length,70,closed?1:0);
      for(const q of pts)rows.push(10,q.x,20,q.y);
    }
  }
  rows.push(0,"ENDSEC",0,"EOF");
  return rows.join("\n")+"\n";
}
export function dimensionSummary(source:CadDocument):string{
  const doc=validateDocument(source);
  return JSON.stringify({name:doc.name,units:"mm",coordinateConvention:"XY right-handed, signed Z depths",
    profiles:doc.profiles,features:doc.features.map(f=>({...f,endZ:f.z+f.depth})),
    note:"Authored sketch and feature dimensions only; not verified final solid or toolpaths."},null,2)+"\n";
}
