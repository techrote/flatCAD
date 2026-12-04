/// <reference lib="webworker" />
import opencascade from "replicad-opencascadejs";
import wasmUrl from "replicad-opencascadejs/wasm?url";
import { Sketcher } from "replicad";
import { getOC, setOC, sketchRectangle, sketchCircle, measureVolume, type Shape3D } from "replicad";
import { polygonPoints } from "./geometry";
import { signedInterval } from "./signed-extrusion";
import { validateDocument, type Feature, type Profile } from "./model";
import type { KernelRequest, KernelResponse, GeometryMesh, KernelStatistics,
  PreviewTool, KernelHistoryFrame } from "./kernel-protocol";

const worker = self as DedicatedWorkerGlobalScope;
let initializePromise: Promise<void> | null = null;

function initialize(): Promise<void> {
  if (!initializePromise) {
    initializePromise = opencascade({ locateFile: () => wasmUrl }).then(oc => {
      setOC(oc);
    }).catch(error => {
      initializePromise = null;
      throw error;
    });
  }
  return initializePromise;
}

function makeTool(profile: Profile, feature: Feature): Shape3D {
  // Preserve signed depth in source; normalize only for B-rep construction.
  const span = signedInterval(feature.z,feature.depth);
  const originZ=span.lower, height=span.height;
  const planeConfig = { plane: "XY" as const };
  if (profile.kind === "rectangle") {
    const cx = profile.x + profile.width / 2;
    const cy = profile.y + profile.height / 2;
    return sketchRectangle(profile.width, profile.height, {
      ...planeConfig, origin: [cx, cy, originZ]
    }).extrude(height);
  }
  if (profile.kind === "circle") {
    return sketchCircle(profile.radius, {
      ...planeConfig, origin: [profile.x, profile.y, originZ]
    }).extrude(height);
  }
  if (profile.kind === "arc") throw new Error("Standalone arcs cannot be extruded");
  if (profile.kind === "path" && !profile.closed) {
    throw new Error("Open lines cannot be extruded: close the path first");
  }
  if (profile.kind === "slot") {
    const dx = profile.x2 - profile.x1;
    const dy = profile.y2 - profile.y1;
    const length = Math.hypot(dx, dy);
    const px = -dy / length * profile.radius;
    const py = dx / length * profile.radius;
    const p0: [number, number] = [profile.x1 + px, profile.y1 + py];
    const p1: [number, number] = [profile.x2 + px, profile.y2 + py];
    const p2: [number, number] = [profile.x2 - px, profile.y2 - py];
    const p3: [number, number] = [profile.x1 - px, profile.y1 - py];
    // A closed wire with two exact circular semicircles, not a tessellated polygon.
    return new Sketcher("XY", [0, 0, originZ])
      .movePointerTo(p0).lineTo(p1).sagittaArcTo(p2, -profile.radius)
      .lineTo(p3).sagittaArcTo(p0, -profile.radius).done()
      .extrude(height);
  }
  const points = profile.kind === "polygon" ? polygonPoints(profile) : profile.points;
  const sketch = new Sketcher("XY", [0, 0, originZ])
    .movePointerTo([points[0].x, points[0].y]);
  for (const point of points.slice(1)) sketch.lineTo([point.x, point.y]);
  return sketch.close().extrude(height);
}

/** Evaluate features from source parameters, never from the display triangle mesh. */
/** One exact replay, optionally retaining B-rep-derived states after each feature. */
function makeSolid(
  document: ReturnType<typeof validateDocument>,
  frames?:KernelHistoryFrame[]
): Shape3D | null {
  const profiles=new Map(document.profiles.map(p=>[p.id,p]));
  let result:Shape3D|null=null;
  try{
    for(const feature of document.features){
      const profile=profiles.get(feature.profileId);
      if(!profile)throw new Error("Missing profile: "+feature.profileId);
      const tool=makeTool(profile,feature);
      let cutSnapshot:PreviewTool|null=null;
      if(frames&&feature.operation==="cut"){
        try{cutSnapshot=measureAndMesh(tool);}catch(error){tool.delete();throw error;}
      }
      if(!result){
        result=tool;
      }else{
        try{
          const next:Shape3D=feature.operation==="add"?result.fuse(tool):result.cut(tool);
          result.delete();
          result=next;
        }finally{tool.delete();}
      }
      if(frames&&result){
        const snapshot=measureAndMesh(result);
        frames.push({featureId:feature.id,operation:feature.operation,
          mesh:snapshot.mesh,statistics:snapshot.statistics,cutTool:cutSnapshot});
      }
    }
    return result;
  }catch(error){
    result?.delete();
    throw error;
  }
}

/** Pinned replicad-opencascadejs 1.1.0 exposes geometric BRepCheck and TopExp.
 * This validates kernel topology/geometry, not machining tolerances or safety. */
function validateSolid(solid:Shape3D):{volumeMm3:number;solidCount:number}{
  if(solid.isNull)throw new Error("B-rep is null");
  const oc=getOC(),analyzer=new oc.BRepCheck_Analyzer(solid.wrapped,true,false,true);
  try{if(!analyzer.IsValid())throw new Error("OpenCascade BRepCheck rejected the solid");}
  finally{analyzer.delete();}
  const explorer=new oc.TopExp_Explorer(solid.wrapped,oc.TopAbs_ShapeEnum.TopAbs_SOLID);
  let solidCount=0;
  try{while(explorer.More()){solidCount++;explorer.Next();}}
  finally{explorer.delete();}
  const volumeMm3=measureVolume(solid);
  if(solidCount===0||!Number.isFinite(volumeMm3)||volumeMm3<=0)
    throw new Error("B-rep has no positive-volume solid");
  return {volumeMm3,solidCount};
}
function measureAndMesh(solid:Shape3D):{mesh:GeometryMesh,statistics:KernelStatistics}{
  const {volumeMm3,solidCount}=validateSolid(solid);
  const bbox=solid.boundingBox;
  const boundsMm=bbox.bounds;
  bbox.delete();
  if(!Number.isFinite(volumeMm3)||volumeMm3<=0)
    throw new Error("B-rep solid has invalid or zero volume");
  // Only actual B-rep edge endpoints qualify as interactive vertices.
  // The triangulation's interior corners must not masquerade as CAD vertices.
  const topologyVertices:number[]=[];
  const seen=new Set<string>();
  const topologyEdges=solid.edges;
  try{
    for(const edge of topologyEdges){
      const ends=[edge.startPoint,edge.endPoint];
      for(const point of ends){
        try{
          const x=point.x,y=point.y,z=point.z;
          const key=[x,y,z].map(v=>Math.round(v*1e6)).join("/");
          if(!seen.has(key)){
            seen.add(key);topologyVertices.push(x,y,z);
          }
        }finally{point.delete();}
      }
    }
  }finally{
    for(const edge of topologyEdges)edge.delete();
  }
  const faces=solid.mesh({tolerance:.08,angularTolerance:.2});
  const edges=solid.meshEdges({tolerance:.08,angularTolerance:.2});
  if(boundsMm.flat().some(v=>!Number.isFinite(v))||[faces.vertices,faces.normals,edges.lines,topologyVertices].some(a=>a.some(v=>!Number.isFinite(v))))
    throw new Error("B-rep produced non-finite bounds or mesh coordinates");
  if(faces.triangles.some(i=>!Number.isInteger(i)||i<0||i>=faces.vertices.length/3))
    throw new Error("B-rep produced invalid display triangle indices");
  return {statistics:{volumeMm3,boundsMm,solidCount},mesh:{
    vertices:faces.vertices,triangles:faces.triangles,
    normals:faces.normals,edgeLines:edges.lines,topologyVertices
  }};
}

/** The cutting tool is a separate exact B-rep before Boolean intersection.
 *  Its full Z range is retained, including overshoot outside the base solid. */
function makeCutTool(
  doc:ReturnType<typeof validateDocument>, ids:readonly string[]
):PreviewTool|null{
  if(!ids.length)return null;
  if(new Set(ids).size!==ids.length)throw new Error("Duplicate cut-tool feature ID");
  const chosen=ids.map(id=>doc.features.find(f=>f.id===id));
  if(chosen.some(f=>!f||f.operation!=="cut"))
    throw new Error("Cut preview references unknown or non-cut feature");
  const toolDoc={...doc,features:(chosen as Feature[]).map(f=>({...f,operation:"add" as const}))};
  const tool=makeSolid(toolDoc);
  if(!tool)throw new Error("No cut-tool geometry");
  try{return measureAndMesh(tool);}finally{tool.delete();}
}

async function handle(request: KernelRequest): Promise<void> {
  try {
    const started=performance.now();
    const document = validateDocument(request.document);
    const validated=performance.now();
    if (!document.features.length) {
      if (request.action === "step") throw new Error("Add an extrusion before exporting STEP");
      worker.postMessage({ id: request.id, ok: true, action: "build", mesh: null, statistics: null, cutTool: null,
        historyFrames:[] } satisfies KernelResponse);
      return;
    }
    await initialize();
    const initialized=performance.now();
    const historyFrames:KernelHistoryFrame[]=[];
    const solid = makeSolid(document,request.includeHistory?historyFrames:undefined);
    if (!solid) throw new Error("No solid created");
    const replayed=performance.now();
    try {
      if (request.action === "step") {
        validateSolid(solid);
        const blob = solid.blobSTEP();
        worker.postMessage({ id: request.id, ok: true, action: "step", blob } satisfies KernelResponse);
        return;
      }
      const snapshot=historyFrames.at(-1);
      const {mesh,statistics}=snapshot
        ? {mesh:snapshot.mesh,statistics:snapshot.statistics}
        : measureAndMesh(solid);
      const cutTool=makeCutTool(document,request.cutToolFeatureIds??[]);
      const finished=performance.now();
      worker.postMessage({
        id:request.id,ok:true,action:"build",mesh,statistics,cutTool,historyFrames,
        timing:{validationMs:validated-started,initializeMs:initialized-validated,replayMs:replayed-initialized,meshMs:finished-replayed,workerTotalMs:finished-started}
      } satisfies KernelResponse);
    } finally {
      solid.delete();
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    worker.postMessage({ id: request.id, ok: false, message } satisfies KernelResponse);
  }
}

// Sequence async work explicitly. Concurrent WASM boolean operations on one runtime are unsafe.
let queue = Promise.resolve();
worker.onmessage = (event: MessageEvent<KernelRequest>) => {
  const request = event.data;
  queue = queue.then(() => handle(request)).catch(error => {
    worker.postMessage({ id: request.id, ok: false, message: String(error) } satisfies KernelResponse);
  });
};
