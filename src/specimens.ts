import {validateDocument,type CadDocument,type Profile,type Feature} from "./model";
export type Specimen={id:string;name:string;description:string;document:CadDocument;volume:number;bounds:[[number,number,number],[number,number,number]]};
const rect=(id:string,x:number,y:number,width:number,height:number):Profile=>({id,kind:"rectangle",x,y,width,height});
const hole=(id:string,x:number,y:number,radius:number):Profile=>({id,kind:"circle",x,y,radius});
const slot=(id:string,x1:number,y1:number,x2:number,y2:number,radius:number):Profile=>({id,kind:"slot",x1,y1,x2,y2,radius});
const add=(profileId:string,z:number,depth:number):Feature=>({id:"add_"+profileId,profileId,operation:"add",z,depth});
const cut=(profileId:string,z:number,depth:number):Feature=>({id:"cut_"+profileId,profileId,operation:"cut",z,depth});
const disk=(r:number)=>Math.PI*r*r;
const capsule=(l:number,r:number)=>2*l*r+disk(r);
function specimen(id:string,name:string,description:string,profiles:Profile[],features:Feature[],volume:number,bounds:Specimen["bounds"]):Specimen{
  return {id,name,description,document:validateDocument({schemaVersion:2,name,units:"mm",profiles,features}),volume,bounds};
}
export function engineeringSpecimens():Specimen[]{
  const panel=[hole("h1",-65,-25,2),hole("h2",65,-25,2),hole("h3",-65,25,2),hole("h4",65,25,2)];
  const pcb=[hole("h1",-35,-25,1.6),hole("h2",35,-25,1.6),hole("h3",-35,25,1.6),hole("h4",35,25,1.6)];
  const fan=[hole("h1",-30,-30,2.3),hole("h2",30,-30,2.3),hole("h3",-30,30,2.3),hole("h4",30,30,2.3)];
  const vents=Array.from({length:15},(_,i)=>hole("v"+i,(i%5-2)*12,(Math.floor(i/5)-1)*12,3));
  return [
    specimen("panel","Instrument front panel","150 × 70 × 3; display opening and four mounting holes",
      [rect("base",-75,-35,150,70),rect("window",-30,-10,60,20),...panel],
      [add("base",0,3),cut("window",3,-3),...panel.map(p=>cut(p.id,3,-3))],
      (150*70-60*20-4*disk(2))*3,[[-75,-35,0],[75,35,3]]),
    specimen("pcb","PCB mounting plate","90 × 70 × 4; four Ø3.2 mounts",
      [rect("base",-45,-35,90,70),...pcb],[add("base",0,4),...pcb.map(p=>cut(p.id,0,4))],
      (90*70-4*disk(1.6))*4,[[-45,-35,0],[45,35,4]]),
    specimen("fan","Fan adapter","80 × 80 × 5; Ø50 aperture, four Ø4.6 mounts",
      [rect("base",-40,-40,80,80),hole("air",0,0,25),...fan],
      [add("base",0,5),cut("air",0,5),...fan.map(p=>cut(p.id,0,5))],
      (80*80-disk(25)-4*disk(2.3))*5,[[-40,-40,0],[40,40,5]]),
    specimen("bracket","Flat L bracket","60 × 60 L profile, 20 mm legs, 6 mm thick",
      [{id:"base",kind:"path",closed:true,points:[{x:0,y:0},{x:60,y:0},{x:60,y:20},{x:20,y:20},{x:20,y:60},{x:0,y:60}]},hole("h1",45,10,3),hole("h2",10,45,3)],
      [add("base",0,6),cut("h1",0,6),cut("h2",0,6)],(2000-2*disk(3))*6,[[0,0,0],[60,60,6]]),
    specimen("fixture","Slotted mounting fixture","120 × 60 × 8; two 50 mm long slots with R4 ends",
      [rect("base",-60,-30,120,60),slot("s1",-25,-15,25,-15,4),slot("s2",-25,15,25,15,4)],
      [add("base",0,8),cut("s1",0,8),cut("s2",0,8)],(120*60-2*capsule(50,4))*8,[[-60,-30,0],[60,30,8]]),
    specimen("recess","Stepped recess plate","80 × 60 × 12; 40 × 30 pocket 4 deep; Ø10 hole through the floor",
      [rect("base",-40,-30,80,60),rect("pocket",-20,-15,40,30),hole("drain",0,0,5)],
      [add("base",0,12),cut("pocket",12,-4),cut("drain",8,-8)],80*60*12-40*30*4-disk(5)*8,[[-40,-30,0],[40,30,12]]),
    specimen("vent","Perforated ventilation plate","80 × 50 × 2; fifteen Ø6 openings",
      [rect("base",-40,-25,80,50),...vents],[add("base",0,2),...vents.map(p=>cut(p.id,0,2))],
      (80*50-15*disk(3))*2,[[-40,-25,0],[40,25,2]]),
    specimen("spacer","Counterbored spacer","Ø30 × 10; Ø8 through, Ø16 counterbore 3 deep",
      [hole("base",0,0,15),hole("bore",0,0,4),hole("counterbore",0,0,8)],
      [add("base",0,10),cut("bore",0,10),cut("counterbore",10,-3)],disk(15)*10-disk(4)*7-disk(8)*3,[[-15,-15,0],[15,15,10]])
  ];
}
