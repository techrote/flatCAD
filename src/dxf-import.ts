/** Bounded ASCII DXF sketch import. Strict planar, explicit mm, no silent omissions. */
import {validateDocument,newId,type CadDocument,type Point2,type Profile} from "./model";
import {normalizeAngle} from "./geometry";
type Pair={code:number;value:string};
function fail(message:string):never{throw new Error("DXF import: "+message);}
function number(value:string|undefined):number{
  if(value===undefined||!value.trim()||!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value))fail("invalid numeric field");
  const n=Number(value);if(!Number.isFinite(n))fail("non-finite numeric field");return n;
}
function one(pairs:Pair[],code:number,defaultValue?:number):number{
  const values=pairs.filter(p=>p.code===code);
  if(!values.length&&defaultValue!==undefined)return defaultValue;
  if(values.length!==1)fail("missing or duplicated group "+code);
  return number(values[0].value);
}
function requireZero(pairs:Pair[],codes:number[]):void{
  for(const code of codes)if(pairs.some(p=>p.code===code&&number(p.value)!==0))fail("nonplanar or unsupported group "+code);
}
function parsePairs(raw:string):Pair[]{
  if(raw.length>2_000_000)fail("file exceeds 2 MB");
  const lines=raw.replace(/^\uFEFF/,"").replace(/\r\n/g,"\n").split("\n");
  if(lines.at(-1)==="")lines.pop();
  if(lines.length%2||lines.length>200_000)fail("invalid group-pair structure");
  const pairs:Pair[]=[];
  for(let i=0;i<lines.length;i+=2){
    const code=lines[i].trim();if(!/^\d{1,4}$/.test(code))fail("invalid group code");
    pairs.push({code:Number(code),value:lines[i+1].trim()});
  }
  return pairs;
}
export function importSketchDXF(raw:string,name="Imported DXF",allocate:()=>string=()=>newId("dxf")):CadDocument{
  const pairs=parsePairs(raw);
  let section="",units:number|undefined,foundEntities=false,foundEOF=false;
  const profiles:Profile[]=[];
  const push=(p:Profile)=>{if(profiles.length>=1000)fail("at most 1000 entities");profiles.push(p);};
  for(let i=0;i<pairs.length;){
    const p=pairs[i];
    if(foundEOF)fail("trailing data after EOF");
    if(p.code===0&&p.value==="SECTION"){
      if(section||pairs[i+1]?.code!==2)fail("malformed section");
      section=pairs[i+1].value;i+=2;
      if(section==="ENTITIES"){if(foundEntities)fail("duplicate ENTITIES section");foundEntities=true;}
      continue;
    }
    if(p.code===0&&p.value==="ENDSEC"){if(!section)fail("ENDSEC without SECTION");section="";i++;continue;}
    if(p.code===0&&p.value==="EOF"){if(section)fail("unclosed section");foundEOF=true;i++;continue;}
    if(section==="HEADER"&&p.code===9&&p.value==="$INSUNITS"){
      if(units!==undefined||pairs[i+1]?.code!==70)fail("invalid or duplicate units");
      units=number(pairs[i+1].value);i+=2;continue;
    }
    if(section!=="ENTITIES"){if(!section&&p.code!==999)fail("unexpected data outside section");i++;continue;}
    if(p.code===999){i++;continue;}
    if(p.code!==0)fail("expected entity type");
    let j=i+1;while(j<pairs.length&&pairs[j].code!==0)j++;
    const fields=pairs.slice(i+1,j);i=j;
    requireZero(fields,[39,38,210,220,67]);
    if(one(fields,230,1)!==1)fail("only default +Z extrusion is supported");
    if(p.value==="CIRCLE"){
      requireZero(fields,[30]);
      push({id:allocate(),kind:"circle",x:one(fields,10),y:one(fields,20),radius:one(fields,40)});
    }else if(p.value==="ARC"){
      requireZero(fields,[30]);
      const start=normalizeAngle(one(fields,50)),sweep=normalizeAngle(one(fields,51)-start);
      push({id:allocate(),kind:"arc",x:one(fields,10),y:one(fields,20),radius:one(fields,40),start,sweep});
    }else if(p.value==="LINE"){
      requireZero(fields,[30,31]);
      push({id:allocate(),kind:"path",closed:false,points:[{x:one(fields,10),y:one(fields,20)},{x:one(fields,11),y:one(fields,21)}]});
    }else if(p.value==="LWPOLYLINE"){
      requireZero(fields,[40,41,42,43]);
      const flags=one(fields,70,0),count=one(fields,90);
      if(![0,1,128,129].includes(flags))fail("unsupported polyline flags");
      if(!Number.isInteger(count)||count<2||count>256)fail("polyline vertex count outside 2..256");
      const vertices:Point2[]=[];let x:number|undefined;
      for(const f of fields){
        if(f.code===10){if(x!==undefined)fail("missing vertex Y");x=number(f.value);}
        if(f.code===20){if(x===undefined)fail("missing vertex X");vertices.push({x,y:number(f.value)});x=undefined;}
      }
      if(x!==undefined||vertices.length!==count)fail("polyline vertex count mismatch");
      // Canonical rectangle recognition only for exact axis-aligned four-corner loops.
      if((flags&1)&&vertices.length===4){
        const xs=[...new Set(vertices.map(q=>q.x))],ys=[...new Set(vertices.map(q=>q.y))];
        if(xs.length===2&&ys.length===2&&new Set(vertices.map(q=>q.x+","+q.y)).size===4&&
          vertices.every((q,k)=>{const n=vertices[(k+1)%4];return (q.x===n.x)!==(q.y===n.y);})){
          push({id:allocate(),kind:"rectangle",x:Math.min(...xs),y:Math.min(...ys),width:Math.abs(xs[1]-xs[0]),height:Math.abs(ys[1]-ys[0])});continue;
        }
      }
      push({id:allocate(),kind:"path",closed:!!(flags&1),points:vertices});
    }else fail("unsupported entity "+p.value+" (no geometry silently discarded)");
  }
  if(!foundEOF||!foundEntities||!profiles.length)fail("missing EOF, ENTITIES or supported geometry");
  if(units!==4)fail("explicit $INSUNITS=4 (mm) required; no implicit scaling");
  return validateDocument({schemaVersion:2,name,units:"mm",profiles,features:[]});
}
