import type {CadDocument} from "./model";
import type {KernelBuild,KernelAction,KernelRequest,KernelResponse} from "./kernel-protocol";
type Pending={resolve:(value:any)=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>;started:number};
type Options={cutToolFeatureIds?:string[];includeHistory?:boolean};
export class KernelClient{
  private worker:Worker|null=null;
  private readonly pending=new Map<number,Pending>();
  private nextId=1;
  private disposed=false;
  constructor(private readonly factory:()=>Worker=()=>new Worker(new URL("./kernel-worker.ts",import.meta.url),{type:"module"}),
    private readonly timeoutMs=180000,private readonly queueLimit=12){}
  private reset(worker:Worker,error:Error):void{
    // Late messages from a dead generation can never satisfy current requests.
    if(this.worker!==worker)return;
    this.worker=null;worker.terminate();
    for(const entry of this.pending.values()){clearTimeout(entry.timer);entry.reject(error);}
    this.pending.clear();
  }
  private ensureWorker():Worker{
    if(this.disposed)throw new Error("CAD kernel closed");
    if(this.worker)return this.worker;
    const worker=this.factory();this.worker=worker;
    worker.onmessage=({data}:MessageEvent<KernelResponse>)=>{
      if(this.worker!==worker)return;
      const entry=this.pending.get(data.id);if(!entry)return;
      this.pending.delete(data.id);clearTimeout(entry.timer);
      if(!data.ok){entry.reject(new Error(data.message));return;}
      if(data.action==="step"){entry.resolve(data.blob);return;}
      entry.resolve({mesh:data.mesh,statistics:data.statistics,cutTool:data.cutTool,historyFrames:data.historyFrames,
        timing:data.timing?{...data.timing,roundTripMs:performance.now()-entry.started}:undefined});
    };
    worker.onerror=event=>this.reset(worker,new Error(event.message||"CAD worker failed; retry to restart"));
    worker.onmessageerror=()=>this.reset(worker,new Error("CAD worker message decoding failed; retry to restart"));
    return worker;
  }
  private request<T>(action:KernelAction,document:CadDocument,options:Options={}):Promise<T>{
    if(this.pending.size>=this.queueLimit)return Promise.reject(new Error("CAD worker busy; retry after the current operation"));
    return new Promise<T>((resolve,reject)=>{
      const worker=this.ensureWorker(),id=this.nextId++;
      const timer=setTimeout(()=>this.reset(worker,new Error("CAD worker timed out; retry to restart")),this.timeoutMs);
      this.pending.set(id,{resolve,reject,timer,started:performance.now()});
      const message:KernelRequest={id,action,document,cutToolFeatureIds:options.cutToolFeatureIds,includeHistory:options.includeHistory};
      try{worker.postMessage(message);}
      catch(error){this.reset(worker,error instanceof Error?error:new Error(String(error)));}
    });
  }
  build(document:CadDocument,options:Options={}):Promise<KernelBuild>{return this.request("build",document,options);}
  exportSTEP(document:CadDocument):Promise<Blob>{return this.request("step",document);}
  /** Explicit recovery rejects outstanding requests and leaves the last valid UI mesh intact. */
  restart():void{if(this.worker)this.reset(this.worker,new Error("CAD worker restarted"));}
  dispose():void{this.disposed=true;if(this.worker)this.reset(this.worker,new Error("CAD kernel closed"));}
}
