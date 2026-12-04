// Portable evaluation server. No API, external networking, filesystem writes or dependencies.
import http from "node:http";
import {readdirSync,statSync,createReadStream} from "node:fs";
import {join,relative,dirname,extname,sep} from "node:path";
import {fileURLToPath} from "node:url";
const root=join(dirname(fileURLToPath(import.meta.url)),"app");
const mime={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",
  ".css":"text/css; charset=utf-8",".wasm":"application/wasm",".json":"application/json",".png":"image/png",
  ".svg":"image/svg+xml",".ico":"image/x-icon",".woff2":"font/woff2"};
const files=new Map();
function scan(dir){
  for(const entry of readdirSync(dir,{withFileTypes:true})){
    const path=join(dir,entry.name);
    if(entry.isSymbolicLink())throw new Error("Package must not contain symbolic links");
    if(entry.isDirectory())scan(path);
    else if(entry.isFile()){
      const key="/"+relative(root,path).split(sep).join("/");
      files.set(key,{path,length:statSync(path).size,type:mime[extname(path)]||"application/octet-stream"});
    }
  }
}
scan(root);
if(!files.has("/index.html")||![...files.keys()].some(p=>p.endsWith(".wasm")))throw new Error("Incomplete application package");
const port=Number(process.argv[2]||4173);
if(!Number.isInteger(port)||port<1024||port>65535)throw new Error("Invalid port");
const server=http.createServer((req,res)=>{
  if(req.headers.host!=="127.0.0.1:"+port){res.writeHead(403).end();return;}
  if(req.method!=="GET"&&req.method!=="HEAD"){res.writeHead(405).end();return;}
  let key;
  try{key=decodeURIComponent((req.url||"/").split("?")[0]);}catch{res.writeHead(400).end();return;}
  const file=files.get(key==="/"?"/index.html":key);
  if(!file){res.writeHead(404).end("Not found");return;}
  res.writeHead(200,{"Content-Type":file.type,"Content-Length":file.length,
    "X-Content-Type-Options":"nosniff","Cache-Control":"no-store","Referrer-Policy":"no-referrer"});
  if(req.method==="HEAD"){res.end();return;}
  const stream=createReadStream(file.path);stream.on("error",()=>res.destroy());stream.pipe(res);
});
server.on("error",error=>{console.error("flatCAD cannot start: "+error.message);process.exitCode=1;});
server.listen(port,"127.0.0.1",()=>console.log("flatCAD running at http://127.0.0.1:"+port+"/ (Ctrl+C to stop)"));
