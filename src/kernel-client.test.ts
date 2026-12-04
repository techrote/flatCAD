import {describe,it,expect,vi} from "vitest";
import {KernelClient} from "./kernel-client";
import {DEMO} from "./model";
import type {KernelRequest} from "./kernel-protocol";
class FakeWorker{
  onmessage:((event:any)=>void)|null=null;onerror:((event:any)=>void)|null=null;onmessageerror:((event:any)=>void)|null=null;
  requests:KernelRequest[]=[];terminated=false;
  postMessage(request:KernelRequest){this.requests.push(request);}
  terminate(){this.terminated=true;}
  success(id:number){this.onmessage?.({data:{id,ok:true,action:"build",mesh:null,statistics:null,cutTool:null,historyFrames:[]}});}
}
function setup(timeout=10000,limit=12){
  const workers:FakeWorker[]=[];
  const client=new KernelClient(()=>{const w=new FakeWorker();workers.push(w);return w as unknown as Worker;},timeout,limit);
  return {client,workers};
}
describe("kernel generation recovery",()=>{
  it("rejects all affected requests, restarts lazily and ignores late responses",async()=>{
    const {client,workers}=setup();
    const a=client.build(DEMO),b=client.build(DEMO),rejections=Promise.allSettled([a,b]);
    workers[0].onerror?.({message:"synthetic worker failure"});
    expect((await rejections).map(r=>r.status)).toEqual(["rejected","rejected"]);
    expect(workers[0].terminated).toBe(true);
    const c=client.build(DEMO),id=workers[1].requests[0].id;
    workers[0].success(id);workers[1].success(id);
    expect((await c).statistics).toBeNull();client.dispose();
  });
  it("bounded queue refuses excess work and timeout resets generation",async()=>{
    vi.useFakeTimers();
    try{
      const {client,workers}=setup(10,1);
      const pending=client.build(DEMO),rejected=expect(pending).rejects.toThrow("timed out");
      await expect(client.build(DEMO)).rejects.toThrow("busy");
      await vi.advanceTimersByTimeAsync(11);await rejected;
      expect(workers[0].terminated).toBe(true);
      const next=client.build(DEMO);workers[1].success(workers[1].requests[0].id);await next;
      client.dispose();await expect(client.build(DEMO)).rejects.toThrow("closed");
    }finally{vi.useRealTimers();}
  });
});
