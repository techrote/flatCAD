import "./styles.css";
import "./workbench.css";
import "./layout.css";
import {
  DEMO, appendFeature, appendProfile, deleteFeature, deleteProfile, newId, updateProfile, validateDocument,
  type CadDocument, type Feature, type Profile, type Point2
} from "./model";
import { isClosed, translate, normalizeAngle } from "./geometry";
import {tangentArc,editLine} from "./drafting";
import {precisionCopies,plateRegion,checkReference,type Pattern} from "./precision";
import {engineeringSpecimens} from "./specimens";
import {importSketchDXF} from "./dxf-import";
import {sketchSVG,sketchDXF,dimensionSummary} from "./sketch-interchange";
import { nextSelection, selectedProfiles, suggestGroupOperation, documentWithExtrusions, documentWithMovedProfiles } from "./selection";
import { placeExtrudeMenu } from "./extrude-placement";
import { depthToFace } from "./signed-extrusion";
import { NAVIGATION_HINTS, NAVIGATION_LABELS, NAVIGATION_PRESETS, type NavigationPreset } from "./navigation";
import type { KernelBuild, KernelHistoryFrame } from "./kernel-protocol";
import { FeatureHistoryPanel } from "./history-panel";
import { withoutCylinderSeams } from "./display-edges";
import { ParameterManager } from "./parameter-panel";
import { numericExpression,isNumericLiteral,unbindDirectEdits } from "./parameters";
import { installNumericWheel } from "./wheel-fields";
import { WorkspaceLayoutController } from "./workspace-layout";
import { featureForSurface, formatSurfaceTarget, type SurfaceTarget } from "./surface-interaction";
import { SketchCanvas, type SketchTool } from "./sketch-canvas-v2";
import { KernelClient } from "./kernel-client";
import { Preview } from "./preview";
import { createRenderNav } from "./render-nav";
import {FloatRenderManager} from "./floating-views";
import {FloatingSketchToolbar} from "./floating-toolbar";
import {installFloatingFrame} from "./floating-frame";
import {FLOAT_OPACITY_KEY,loadFloatOpacity,saveFloatOpacity,validateFloatOpacity} from "./floating-opacity";
import type {GeometryMesh} from "./kernel-protocol";
import {loadRenderSettings,saveRenderSettings,validateRenderSettings,
  DEFAULT_RENDER_SETTINGS,CLEAN_CAD_RENDER_SETTINGS,RENDER_SETTINGS_KEY,
  type RenderSettings} from "./render-settings";
import {
  ACTION_LABELS, PREFS_KEY, chordFromEvent, defaultPreferences, displayShortcut,
  loadPreferences, savePreferences, validatePreferences, validateShortcut, DEFAULT_SKETCH_TEXT, SKETCH_FONT_FAMILIES,
  type Preferences, type ShortcutAction
} from "./preferences";

const PROJECT_KEY="flatcad.project.v1";
const root=document.getElementById("app");
if(!root)throw new Error("Missing #app");
root.innerHTML=[
  '<div class="shell workbench">',
  '  <header class="topbar workbench-header">',
  '    <div class="brand"><span class="brand-icon">▣</span><div><strong>flat<span>CAD</span></strong><small>XY · 2.5D</small></div></div>',
  '    <input id="document-name" aria-label="Project name" maxlength="128" title="Project name">',
  '    <nav id="menus" class="menu-triggers" aria-label="Application menus">',
  '      <button data-menu="file" class="menu-trigger">File</button>',
  '      <button data-menu="sketch" class="menu-trigger">Sketch</button>',
  '      <button data-menu="model" class="menu-trigger">Model</button>',
  '      <button data-menu="view" class="menu-trigger">View</button>',
  '      <button data-menu="layout" class="menu-trigger">Layout</button>',
  '      <button data-menu="render" class="menu-trigger">Render</button>',
  '      <button data-menu="keybinds" class="menu-trigger">Keybinds</button>',
  '      <button data-menu="settings" class="menu-trigger">Settings</button>',
  '      <div id="menu-popover" class="menu-popover" hidden role="menu"></div>',
  '    </nav>',
  '    <button id="quick-extrude" class="button primary" title="Extrude or cut selected profile (E)">Extrude <kbd>E</kbd></button>',
  '    <input type="file" id="project-input" accept=".json,.flatcad.json,application/json" hidden>',
  '    <input type="file" id="settings-input" accept=".json,application/json" hidden>',
  '    <input type="file" id="dxf-input" accept=".dxf" hidden>',
  '  </header>',
  '  <main id="workbench-layout" class="workspace workbench-layout">',
  '    <section class="panel sketch-section workbench-sketch">',
  '      <div class="panel-head compact-head sketch-titlebar"><div class="header-label"><span class="panel-index">01</span><div><strong>Sketch</strong><small>XY · millimetres</small></div></div>',
  '        <div id="tool-dock-cluster" class="tool-dock-cluster">',
  '          <button id="tool-dock-toggle" class="rail-tool dock-anchor" aria-label="Dock sketch tools" aria-pressed="false" title="Click to dock/undock; drag along titlebar to move"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="5" r="2"/><path d="M12 7v14M4 13H2a10 10 0 0 0 20 0h-2M5 13l2-2m12 2-2-2"/></svg></button>',
  '          <div id="tool-dock-slot" class="tool-dock-slot" aria-label="Docked sketch tools"></div>',
  '        </div>',
  '        <span id="sketch-context" class="chip">Select</span>',
  '        <div class="sketch-title-actions">',
  '          <button id="grid-quick" class="text-button" title="Grid settings (G)">⊞ Grid</button>',
  '          <span id="zoom" class="titlebar-zoom">4 px/mm</span>',
  '          <span id="profile-count" class="titlebar-profiles">3 profiles</span>',
  '          <button id="undo" class="titlebar-action" aria-label="Undo" title="Undo (Ctrl+Z)">↶</button>',
  '          <button id="redo" class="titlebar-action" aria-label="Redo" title="Redo (Ctrl+Shift+Z)">↷</button>',
  '        </div></div>',
  '      <div id="sketch-wrap" class="sketch-wrap">',
  '        <canvas id="sketch" aria-label="2D CAD sketch canvas">Canvas 2D is required</canvas>',
  '        <div id="sketch-tool-rail" class="tool-rail" role="toolbar" aria-label="Sketching tools">',
  '          <button id="tool-dock-float" class="rail-tool dock-anchor" title="Anchor tools in titlebar" aria-label="Anchor tools in titlebar"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="5" r="2"/><path d="M12 7v14M4 13H2a10 10 0 0 0 20 0h-2M5 13l2-2m12 2-2-2"/></svg></button>',
  '          <button data-tool="select" title="Select (V)" class="rail-tool active" aria-label="Select">↖</button>',
  '          <button data-tool="line" title="Line or polyline (L)" class="rail-tool" aria-label="Line">╱</button>',
  '          <button data-tool="rectangle" title="Corner rectangle (R)" class="rail-tool" aria-label="Rectangle">▭</button>',
  '          <button data-tool="centerRectangle" title="Centre rectangle (Shift+R)" class="rail-tool" aria-label="Centre rectangle">▣</button>',
  '          <button data-tool="circle" title="Circle (C)" class="rail-tool" aria-label="Circle">◯</button>',
  '          <button data-tool="polygon" title="Regular polygon (P)" class="rail-tool" aria-label="Polygon">⬡</button>',
  '          <button data-tool="slot" title="Slot (S)" class="rail-tool" aria-label="Slot">⬭</button>',
  '          <button data-tool="pan" title="Pan (M or middle mouse)" class="rail-tool" aria-label="Pan">✥</button>',
  '          <span class="rail-divider"></span>',
  '          <button data-tool="extrude" title="Extrude / Cut (E)" class="rail-tool" aria-label="Extrude or cut">↥</button>',
  '        </div>',
  '        <div id="shape-options" class="floating-tool-options" hidden></div>',
  '        <div id="selection-bar" class="selection-bar" hidden>',
  '          <span id="selection-count" class="selection-count" hidden>0 selected</span>',
  '          <button id="selection-extrude" title="Extrude or cut selection (E)">↥ Extrude</button>',
  '          <button id="selection-duplicate" title="Duplicate (Ctrl+D)">⧉</button>',
  '          <button id="selection-properties" title="Exact dimensions">▤</button>',
  '          <button id="selection-delete" title="Delete selected">×</button>',
  '        </div>',
  '        <section id="extrude-flyout" class="extrude-flyout" aria-label="Extrude or cut" hidden>',
  '          <div class="flyout-head"><strong>Extrude</strong><button id="cancel-extrude" aria-label="Cancel extrusion">×</button></div>',
  '          <div id="extrude-target" class="flyout-subtitle"></div>',
  '          <label class="field"><span>Operation</span><select id="extrude-mode"><option value="auto">Auto</option><option value="add">Add / Join</option><option value="cut">Cut</option></select></label>',
  '          <div class="field-row"><label class="field"><span>Start Z · mm</span><input type="text" inputmode="decimal" id="extrude-z" value="0" title="Click a horizontal face in Solid view to fill Start Z"></label>',
  '            <label class="field"><span>Depth · mm</span><input type="text" inputmode="decimal" id="extrude-depth" value="8" title="Signed depth: negative extrudes down; click a horizontal face for a target elevation"></label></div>',
  '          <label class="check through-all"><input type="checkbox" id="extrude-through"> Through all (cut)</label>',
  '          <label class="check live-preview"><input type="checkbox" id="extrude-preview" checked> Preview in solid view</label>',
  '          <div class="flyout-face-hint">ⓘ Click a horizontal face in Solid view to fill the last-focused <strong>Start Z</strong> or <strong>Depth</strong> field.</div>',
  '          <span id="extrude-preview-error" class="preview-error" role="status" hidden></span>',
  '          <div class="form-actions"><button id="apply-extrude" class="button primary">Apply <kbd>Enter</kbd></button><button id="dismiss-extrude" class="button muted-button">Cancel</button></div>',
  '          <small class="flyout-hint">Drag the amber arrow to set positive or negative depth</small>',
  '          <small id="extrude-nav-hint" class="flyout-nav-hint">MMB pan · Shift+MMB orbit</small>',
  '        </section>',
  '        <div id="canvas-hint" class="canvas-hint">Select a shape or press a drawing shortcut</div>',
  '      </div>',
  '    </section>',
  '    <div id="main-resizer" class="panel-resizer main-resizer" role="separator" tabindex="0" aria-label="Resize Sketch and Solid panels" aria-valuemin="10" aria-valuemax="90"></div>',
  '    <aside id="workbench-side" class="workbench-side">',
  '      <section class="panel preview-panel">',
  '        <div class="panel-head compact-head solid-titlebar"><div class="header-label"><span class="panel-index">02</span><div><strong>Solid</strong><small>Orbit · zoom · inspect</small></div></div>',
  '          <div class="solid-view-actions"><span id="solid-volume" class="solid-volume" title="Exact B-rep volume" aria-label="Solid volume">— mm³</span>',
  '            <span id="status-dot" class="live-dot" title="CAD ready" aria-label="CAD status"></span>',
  '            <button id="fit-solid" class="text-button" title="Fit solid (F)">⊞ Fit <kbd>F</kbd></button><span class="chip">Z ↑</span>',
  '          </div></div>',
  '        <div id="preview" class="preview-root"><span class="placeholder">Loading 3D preview…</span></div>',
  '        <span id="face-target-label" class="face-target-label" hidden></span>',
  '        <div id="face-context-menu" class="face-context-menu" role="menu" hidden></div>',
  '        <span id="solid-preview-status" class="solid-preview-status" hidden>PREVIEW · NOT APPLIED</span>',
  '        <span id="cut-tool-metrics" class="cut-tool-metrics" hidden></span>',
  '        <span id="status" class="status-feedback" role="status" aria-live="polite">Preparing workspace…</span>',
  '      </section>',
  '      <div id="side-resizer" class="panel-resizer side-resizer" role="separator" tabindex="0" aria-label="Resize Solid and inspector panels" aria-valuemin="10" aria-valuemax="90"></div>',
  '      <div class="inspector-drawer">',
  '        <details id="properties-details" class="drawer"><summary>Properties <span id="selection-name" class="muted">Nothing selected</span></summary>',
  '          <div id="inspector" class="drawer-content"></div></details>',
  '        <details id="history-details" class="drawer history-drawer"><summary>Feature history <span id="feature-count" class="muted">0 operations</span></summary>',
  '          <div id="history-inline-host"><div id="feature-list" class="drawer-content history-content"></div></div></details>',
  '        <details id="profiles-details" class="drawer"><summary>Profiles <span class="muted">Open list</span></summary>',
  '          <div id="profile-list" class="drawer-content"></div></details>',
  '      </div>',
  '    </aside>',
  '    <section id="history-timeline" class="history-timeline panel" aria-label="Feature timeline">',
  '      <div class="timeline-head"><strong>History</strong><span id="timeline-indicator">Current solid</span><button id="timeline-now" class="titlebar-action" title="Show current final solid">↪ Now</button></div>',
  '      <div id="timeline-content" class="timeline-content"></div>',
  '    </section>',
  '  </main>',
  '</div>',
  '<dialog id="shortcuts-dialog" class="settings-dialog"><div class="dialog-head"><div><strong>Keyboard shortcuts</strong><small>Click a key to rebind it. Empty means unassigned.</small></div><button data-close="shortcuts-dialog">×</button></div>',
  '  <div id="shortcut-rows" class="dialog-scroll"></div><div id="shortcut-error" role="alert" class="validation-error"></div>',
  '  <footer><button id="shortcut-reset" class="button">Reset defaults</button><button id="settings-export" class="button">Export settings JSON</button><button id="settings-import" class="button">Import JSON</button><button data-close="shortcuts-dialog" class="button primary">Done</button></footer></dialog>',
  '<dialog id="grid-dialog" class="settings-dialog"><div class="dialog-head"><div><strong>Grid and snapping</strong><small>Three independent scales · millimetres</small></div><button data-close="grid-dialog">×</button></div>',
  '  <div id="grid-rows" class="dialog-scroll"></div><div id="grid-error" role="alert" class="validation-error"></div>',
  '  <footer><button id="grid-reset" class="button">Reset defaults</button><button data-close="grid-dialog" class="button primary">Done</button></footer></dialog>',
  '<dialog id="navigation-dialog" class="settings-dialog"><div class="dialog-head"><div><strong>CAD navigation controls</strong><small>Choose the mouse behavior familiar from your CAD application.</small></div><button data-close="navigation-dialog">×</button></div>',
  '  <div class="dialog-scroll"><label class="field"><span>Control scheme</span><select id="navigation-preset" aria-label="Navigation control scheme"></select></label><p id="navigation-hint" class="navigation-hint"></p>',
  '  <label class="check remember-surface-setting"><input id="remember-surfaces" type="checkbox" checked> Remember mouse interaction surfaces</label>',
  '  <small class="navigation-hint">When enabled, a new extrusion starts at the last clicked horizontal face elevation.</small></div>',
  '  <footer><button data-close="navigation-dialog" class="button primary">Done</button></footer></dialog>',
  '<dialog id="text-dialog" class="settings-dialog"><div class="dialog-head"><div><strong>Sketch text</strong><small>Canvas annotation typography</small></div><button data-close="text-dialog">×</button></div>',
  '  <div class="dialog-scroll text-settings"><label class="field"><span>Font</span><select id="sketch-font-family" aria-label="Sketch font"></select></label>',
  '  <label class="field"><span>Size (px)</span><input id="sketch-font-size" type="number" min="10" max="32" step="1" aria-label="Sketch font size"></label>',
  '  <label class="field"><span>Weight</span><select id="sketch-font-weight" aria-label="Sketch font weight"><option value="400">Regular</option><option value="500">Medium</option><option value="600">Semibold</option><option value="700">Bold</option></select></label></div>',
  '  <footer><button id="sketch-text-reset" class="button">Reset sketch text</button><button data-close="text-dialog" class="button primary">Done</button></footer></dialog>',
  '<dialog id="layout-dialog" class="settings-dialog"><div class="dialog-head"><div><strong>Workspace tiles</strong><small>Rearrange the existing controls without changing CAD data</small></div><button data-close="layout-dialog">×</button></div>',
  '  <div class="dialog-scroll"><label class="field"><span>Desktop layout</span><select id="tile-mode"><option value="split">Sketch + Solid with inspector below</option><option value="columns">Three adjustable columns</option><option value="float">Float — movable, resizable Solid viewport</option></select></label>',
  '  <div id="tile-order" class="tile-order" aria-label="Tile arrangement"></div>',
  '  <label class="layout-tile-visibility"><input id="tiled-solid-visible" type="checkbox" checked> Show tiled Solid viewport</label>',
  '  <label class="layout-float-opacity"><span>Floating-window background opacity <output id="float-opacity-value">20%</output></span><input id="float-opacity" type="range" min="0" max="100" step="5" value="20" aria-label="Floating-window background opacity"></label></div>',
  '  <footer><button id="tile-reset" class="button">Reset workspace</button><button data-close="layout-dialog" class="button primary">Done</button></footer></dialog>',
  '<dialog id="render-dialog" class="settings-dialog render-inspector"><div class="dialog-head"><div><strong>Render inspector</strong><small>Live display tuning · native CAD remains unchanged</small></div><button data-close="render-dialog" aria-label="Close render inspector">×</button></div>',
  '  <div class="dialog-scroll"><fieldset class="render-group"><legend>Antialiasing</legend>',
  '    <details id="render-ao-diagnostics" class="render-advanced"><summary>Experimental AO diagnostics (not yet qualified)</summary>',
  '    <label class="check render-effect-option"><input id="render-ao" type="checkbox"> Enable SSAO test</label>',
  '    <label class="render-knob"><span>AO sampling radius <output id="render-ao-radius-value">8</output></span><input id="render-ao-radius" type="range" min="0" max="24" step="1" value="8"></label>',
  '    <small class="navigation-hint">Diagnostic only: AO has not shown measurable model occlusion in current automated screenshots. Off by default.</small></details>',
  '    <label class="field"><span>MSAA samples (independent of AO)</span><select id="render-msaa"><option value="browser">Browser default</option><option value="0">Off (0 samples)</option><option value="2">2 samples</option><option value="4">4 samples</option><option value="8">8 samples</option></select></label>',
  '    <label class="field"><span>Requested SSAA resolution</span><select id="render-supersampling"><option value="1">Native (1×)</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="1.75">1.75×</option><option value="2">2×</option><option value="2.5">2.5×</option><option value="3">3×</option><option value="4">4×</option><option value="8">8× (experimental)</option></select></label>',
  '    <label class="field"><span>Max framebuffer pixels per view</span><select id="render-pixel-budget"><option value="8000000">8M · safe default</option><option value="16000000">16M</option><option value="32000000">32M · experimental</option><option value="64000000">64M · experimental</option></select></label>',
  '    <label class="field"><span>Canvas downsampling</span><select id="render-downsample"><option value="browser">Browser smoothing (default)</option><option value="nearest">Nearest / pixelated (diagnostic)</option></select></label>',
  '    <small id="render-resolution-info" class="navigation-hint" aria-live="polite">Resolution and MSAA limits shown here.</small>',
  '  </fieldset><fieldset class="render-group"><legend>CAD edges</legend>',
  '    <label class="check render-effect-option"><input id="render-lines-enabled" type="checkbox" checked> Lines</label>',
  '    <label class="render-knob"><span>Line width (CSS px) <output id="render-edge-width-value">1.00 px</output></span><input id="render-edge-width" type="range" min="0.5" max="5" step="0.25" value="1"></label>',
  '    <label class="render-knob"><span>Line opacity <output id="render-edge-opacity-value">100%</output></span><input id="render-edge-opacity" type="range" min="0" max="1" step="0.05" value="1"></label>',
  '    <label class="render-colour">Line colour <input id="render-edge-color" type="color" value="#000000"></label>',
  '  </fieldset><fieldset class="render-group"><legend>Lighting</legend>',
  '    <label class="render-knob"><span>Ambient light <output id="render-light-ambient-value">2.0</output></span><input id="render-light-ambient" type="range" min="0" max="4" step="0.25" value="2"></label>',
  '    <label class="render-knob"><span>Directional key <output id="render-light-key-value">3.0</output></span><input id="render-light-key" type="range" min="0" max="5" step="0.25" value="3"></label>',
  '    <small class="navigation-hint">Existing fill light remains at 1.0. All settings are UI preferences.</small>',
  '  </fieldset></div>',
  '  <footer><button id="render-clean-preset" class="button">Clean CAD preset</button><button id="render-reset" class="button">Reset render</button><button data-close="render-dialog" class="button primary">Done</button></footer></dialog>'
].join("\n");

function byId<T extends HTMLElement=HTMLElement>(id:string):T{
  const element=document.getElementById(id);
  if(!element)throw new Error("Element not found: "+id);
  return element as T;
}
function button(id:string):HTMLButtonElement{return byId<HTMLButtonElement>(id);}
function input(id:string):HTMLInputElement{return byId<HTMLInputElement>(id);}
function select(id:string):HTMLSelectElement{return byId<HTMLSelectElement>(id);}
function status(message:string,error=false):void {
  const notice=byId("status");
  notice.textContent=message;
  notice.classList.toggle("error",error);
  byId("status-dot").classList.toggle("error",error);
  byId("status-dot").title=message;
}
function setVolume(volume:number|null,previewing=false):void{
  const label=byId("solid-volume");
  label.textContent=volume!==null&&Number.isFinite(volume)
    ?(previewing?"Preview ":"")+volume.toLocaleString("en-GB",{
      minimumFractionDigits:2,maximumFractionDigits:2})+" mm³"
    :"— mm³";
  label.dataset.mode=previewing?"preview":"committed";
  if(volume!==null&&Number.isFinite(volume))
    label.dataset.volumeMm3=String(volume);
  else delete label.dataset.volumeMm3;
}
function initialDocument():CadDocument{
  try{
    const saved=localStorage.getItem(PROJECT_KEY);
    return saved?validateDocument(JSON.parse(saved)):DEMO;
  }catch{return DEMO;}
}
let doc=initialDocument();
let prefs=loadPreferences();
let renderSettings=loadRenderSettings();
let floatOpacity=loadFloatOpacity();
function applyFloatOpacity(value:number):void{
  floatOpacity=validateFloatOpacity(value);
  document.documentElement.style.setProperty("--flatcad-float-opacity",String(floatOpacity));
  input("float-opacity").value=String(Math.round(floatOpacity*100));
  byId("float-opacity-value").textContent=Math.round(floatOpacity*100)+"%";
}
applyFloatOpacity(floatOpacity);
let history:CadDocument[]=[doc],historyIndex=0;
let selectedId:string|null=null,selectedIds:string[]=[],activeTool:SketchTool="select";
let activeMenu:string|null=null;
let extrudeTarget:string|null=null,extrudeTargets:string[]=[];
let extrudeCommitToken=0;
let extrudeCursor:{x:number,y:number}|null=null;
let facePickField:"z"|"depth"="depth";
let lastSurfaceZ:number|null=null;
let contextSurface:SurfaceTarget|null=null;
let contextFeatureId:string|null=null;
let previewEnabled=true,previewToken=0,previewInFlight=false;
let previewTimer:ReturnType<typeof setTimeout>|undefined;
let committedBuild:KernelBuild|null=null;
let historySnapshotDoc:CadDocument|null=null;
let historyFrames:KernelHistoryFrame[]|null=null;
let thumbnailsRequestedFor:CadDocument|null=null;
let thumbnailToken=0;
let shortcutRecording:ShortcutAction|null=null;
let lastStats:{volumeMm3:number,boundsMm:[[number,number,number],[number,number,number]]}|null=null;
let generation=0,buildTimer:ReturnType<typeof setTimeout>|undefined;
let slotRadius=3;

const kernel=new KernelClient();
const parameterManager=new ParameterManager(
  document.querySelector<HTMLElement>(".inspector-drawer")!,
  next=>change(next),
  message=>status(message,true)
);
let historyCutTimer:ReturnType<typeof setTimeout>|undefined;
let historyCutToken=0;
const HISTORY_CUT_FLASH_MS=867;
const historyPanel=new FeatureHistoryPanel(
  byId("feature-list"),
  feature=>safe(()=>updateFeature(feature)),
  feature=>safe(()=>change(deleteFeature(doc,feature.id))),
  (id,frame)=>inspectFeatureHistory(id,frame),
  (feature,field,raw)=>safe(()=>{
    setBoundValue("feature:"+feature.id+":"+field,raw,value=>({
      ...doc,features:doc.features.map(f=>f.id===feature.id?{...f,[field]:value}:f)
    }));
  })
);
/** History inspection is a viewport state, not an undoable document edit.
 *  When frames are loading we retain the current solid until an exact B-rep
 *  snapshot is available; clicking Now restores the authoritative tip.
 */
function inspectFeatureHistory(id:string|null,frame:KernelHistoryFrame|null):void{
  const host=byId("preview");
  ++historyCutToken;
  clearTimeout(historyCutTimer);
  delete host.dataset.historyCutOverlay;
  if(!id){
    delete host.dataset.historyFeatureId;
    delete host.dataset.historyFeatureCount;
    setHistoryInspectionAll(false);
    byId("timeline-indicator").textContent="Current solid";
    if(committedBuild)showSolidMesh(
      withoutCylinderSeams(committedBuild.mesh,doc),{preserveCamera:true});
    setVolume(committedBuild?.statistics?.volumeMm3??null);
    return;
  }
  if(!frame){
    byId("timeline-indicator").textContent="Preparing historical solid…";
    ensureHistoryThumbnails();
    return;
  }
  if(extrudeTargets.length)closeExtrude();
  const mesh=withoutCylinderSeams(frame.mesh,doc);
  const showCut=frame.operation==="cut"&&Boolean(frame.cutTool?.mesh?.triangles.length);
  showSolidMesh(mesh,{preserveCamera:true,
    ...(showCut?{pending:"cut" as const,cutTool:frame.cutTool!.mesh}:{})});
  setHistoryInspectionAll(true);
  if(showCut){
    const token=historyCutToken,featureId=id;
    host.dataset.historyCutOverlay="true";
    // Display-only, exact B-rep cutter transparency for precisely 867ms.
    // Timer cancellation prevents old frames flashing over a newer selection.
    historyCutTimer=setTimeout(()=>{
      if(token!==historyCutToken||host.dataset.historyFeatureId!==featureId)return;
      showSolidMesh(mesh,{preserveCamera:true});
      setHistoryInspectionAll(true);
      delete host.dataset.historyCutOverlay;
    },HISTORY_CUT_FLASH_MS);
  }
  const index=doc.features.findIndex(f=>f.id===id);
  byId("timeline-indicator").textContent="After feature "+(index+1)+" of "+doc.features.length;
  host.dataset.historyFeatureId=id;
  host.dataset.historyFeatureCount=String(index+1);
  setVolume(frame.statistics.volumeMm3);
  byId("solid-volume").dataset.mode="history";
  byId("solid-volume").textContent="History · "+
    frame.statistics.volumeMm3.toLocaleString("en-GB",{maximumFractionDigits:2,minimumFractionDigits:2})+" mm³";
}
const canvas=new SketchCanvas(inputCanvas(),doc,prefs,{
  onCreate:p=>safe(()=>{selectedId=p.id;selectedIds=[p.id];change(appendProfile(doc,p));setTool("select");}),
  onCreateMany:profiles=>safe(()=>{
    selectedIds=profiles.map(p=>p.id);selectedId=selectedIds.at(-1)??null;
    change(validateDocument({...doc,profiles:[...doc.profiles,...profiles]}));
  }),
  onEdit:p=>safe(()=>change(updateProfile(doc,p))),
  onEditMany:profiles=>safe(()=>change(documentWithMovedProfiles(doc,profiles))),
  onSelect:(id,additive=false)=>selectProfile(id,additive),
  onExtrude:(id,at)=>openExtrude(id,undefined,at),
  onExtrudeDepth:depth=>{
    const wasThrough=input("extrude-through").checked;
    input("extrude-depth").value=String(depth);
    input("extrude-through").checked=false;
    if(wasThrough&&resolveMode()==="cut"&&lastStats){
      const top=lastStats.boundsMm[1][2];
      input("extrude-z").value=String(depth<0?top:top-depth);
    }
    positionExtrudeMenu();
    scheduleOperationPreview();
  },
  onViewChange:zoom=>{
    byId("zoom").textContent=zoom.toFixed(2)+" px/mm";
    if(extrudeTarget)positionExtrudeMenu();
  },
  onStatus:message=>status(message)
});
function inputCanvas():HTMLCanvasElement{return byId<HTMLCanvasElement>("sketch");}
const floatingSketchTools=new FloatingSketchToolbar(
  byId("sketch-tool-rail"),button("tool-dock-float"),
  byId("sketch-wrap"),byId("tool-dock-slot"),
  ()=>workspaceLayout.setDocked(true)
);
function changeToolDock(docked:boolean):void{
  floatingSketchTools.setDocked(docked);
  byId("workbench-layout").classList.toggle("tools-docked",docked);
  const toggle=button("tool-dock-toggle");
  toggle.setAttribute("aria-pressed",String(docked));
  toggle.setAttribute("aria-label",docked?"Undock sketch tools":"Dock sketch tools");
  toggle.title=docked?"Undock sketch tools (drag to reposition)":"Dock sketch tools (drag to reposition)";
  button("tool-dock-float").hidden=docked;
  requestAnimationFrame(positionDockCluster);
}
const workspaceLayout=new WorkspaceLayoutController(
  byId("workbench-layout"),byId("workbench-side"),
  byId("main-resizer"),byId("side-resizer"),changeToolDock,
  ()=>{
    requestAnimationFrame(positionDockCluster);
    requestAnimationFrame(positionFloatingPanel);
    floatingSketchTools.onLayout();
  }
);
function positionFloatingPanel():void{
  const panel=document.querySelector<HTMLElement>(".preview-panel");
  if(!panel)return;
  const enabled=workspaceLayout.tileMode==="float";
  if(enabled){
    const rect=workspaceLayout.floatingRect;
    panel.style.left=rect.left+"px";
    panel.style.top=rect.top+"px";
    panel.style.width=rect.width+"px";
    panel.style.height=rect.height+"px";
  }else{
    panel.style.removeProperty("left");
    panel.style.removeProperty("top");
    panel.style.removeProperty("width");
    panel.style.removeProperty("height");
  }
  preview?.setFloating(enabled);
}
installFloatingFrame(document.querySelector<HTMLElement>(".preview-panel")!,{
  enabled:()=>workspaceLayout.tileMode==="float",
  onChange:rect=>workspaceLayout.updateFloatingRect(rect),
  onEnd:()=>workspaceLayout.persistFloatingRect()
});
window.addEventListener("resize",()=>requestAnimationFrame(positionFloatingPanel));
/** Keep the anchor at the same titlebar X when the toolbar is moved to it.
 *  Reserve room for all buttons *before* docking to avoid hidden tools. */
function dockAnchorTravel():number{
  const title=byId("tool-dock-cluster").parentElement!;
  const label=title.querySelector<HTMLElement>(".header-label")!;
  const actions=title.querySelector<HTMLElement>(".sketch-title-actions")!;
  const count=byId("sketch-tool-rail").querySelectorAll("[data-tool]").length;
  const fullToolbarWidth=count*30+18;
  return Math.max(0,title.clientWidth-label.offsetWidth-
    actions.offsetWidth-fullToolbarWidth-29-28);
}
/** Dragging the anchor changes only its available flex spacing; the sketch
 * title and right-side commands remain visible rather than being overlapped. */
function positionDockCluster():void{
  const title=byId("tool-dock-cluster").parentElement!;
  const cluster=byId("tool-dock-cluster");
  const label=title.querySelector<HTMLElement>(".header-label")!;
  cluster.style.marginLeft=Math.round(dockAnchorTravel()*workspaceLayout.dockX)+"px";
  cluster.dataset.dockX=String(workspaceLayout.dockX);
}
new ResizeObserver(()=>positionDockCluster()).observe(byId("tool-dock-cluster").parentElement!);
let wasDockDrag=false;
const dockAnchor=button("tool-dock-toggle");
dockAnchor.addEventListener("pointerdown",event=>{
  if(event.button!==0)return;
  const free=Math.max(1,dockAnchorTravel());
  const startX=event.clientX,start=workspaceLayout.dockX;
  let dragged=false;
  dockAnchor.setPointerCapture(event.pointerId);
  const move=(e:PointerEvent)=>{
    if(e.pointerId!==event.pointerId)return;
    if(Math.abs(e.clientX-startX)>4)dragged=true;
    if(dragged)workspaceLayout.setDockX(start+(e.clientX-startX)/free);
  };
  const stop=(e:PointerEvent)=>{
    if(e.pointerId!==event.pointerId)return;
    wasDockDrag=dragged;
    // Browsers may omit click after a drag. Do not suppress an unrelated
    // later click in that case; a genuine post-pointerup click runs first.
    requestAnimationFrame(()=>{wasDockDrag=false;});
    dockAnchor.removeEventListener("pointermove",move);
    dockAnchor.removeEventListener("pointerup",stop);
    dockAnchor.removeEventListener("pointercancel",stop);
    if(dockAnchor.hasPointerCapture(e.pointerId))dockAnchor.releasePointerCapture(e.pointerId);
  };
  dockAnchor.addEventListener("pointermove",move);
  dockAnchor.addEventListener("pointerup",stop);
  dockAnchor.addEventListener("pointercancel",stop);
});
requestAnimationFrame(positionDockCluster);
let preview:Preview|null=null;
let floatingViews:FloatRenderManager|null=null;
try{
  const host=byId("preview");host.replaceChildren();preview=new Preview(host);
  host.parentElement!.append(createRenderNav(preview));
  preview.setNavigationPreset(prefs.navigation);
  preview.setRenderSettings(renderSettings);
  preview.setFacePickHandler(z=>{
    if(z!==null)lastSurfaceZ=z;
    fillFocusedFieldFromFace(z);
  });
  preview.setSurfaceHoverHandler((target,pointer)=>updateSurfaceLabel(target,pointer));
  preview.setSurfaceMenuHandler((target,pointer)=>showSurfaceContext(target,pointer));
  preview.setFloating(workspaceLayout.tileMode==="float");
  requestAnimationFrame(positionFloatingPanel);
}catch(error){
  byId("preview").textContent="3D preview unavailable; sketching and STEP export remain available";
  status(String(error),true);
}
try{
  floatingViews=new FloatRenderManager(
    ()=>prefs.navigation,()=>renderSettings,
    z=>{if(z!==null)lastSurfaceZ=z;fillFocusedFieldFromFace(z);},
    message=>status(message,true)
  );
}catch(error){status("Independent floating views unavailable: "+String(error),true);}
function showSolidMesh(mesh:GeometryMesh|null,
  options:Parameters<Preview["setMesh"]>[1]={}):void{
  preview?.setMesh(mesh,options);
  floatingViews?.setMesh(mesh,options);
}
function setCommittedPickMeshAll(mesh:GeometryMesh|null):void{
  preview?.setCommittedPickMesh(mesh);
  floatingViews?.setCommittedPickMesh(mesh);
}
function setHistoryInspectionAll(active:boolean):void{
  preview?.setHistoryInspection(active);
  floatingViews?.setHistoryInspection(active);
}
function setFaceElevationsAll(z:readonly number[]):void{
  preview?.setFaceElevations(z);
  floatingViews?.setFaceElevations(z);
}
function safe(run:()=>void):void{
  try{run();}
  catch(error){status(error instanceof Error?error.message:String(error),true);render();}
}
function persistDocument():void{
  try{localStorage.setItem(PROJECT_KEY,JSON.stringify(doc));}
  catch{status("Autosave unavailable; use File → Save project",true);}
}
function persistPreferences():void{
  try{
    prefs=validatePreferences(prefs);savePreferences(prefs);canvas.setPreferences(prefs);
    preview?.setNavigationPreset(prefs.navigation);
    floatingViews?.setNavigationPreset(prefs.navigation);
    byId("extrude-nav-hint").textContent=NAVIGATION_HINTS[prefs.navigation];
    input("remember-surfaces").checked=prefs.rememberSurfaces;
    root!.style.setProperty("--sketch-text-size",prefs.sketchText.sizePx+"px");
    if(extrudeTarget)positionExtrudeMenu();
  }catch(error){status("Settings invalid: "+String(error),true);}
}
function change(next:CadDocument,preflight?:KernelBuild):void{
  historyPanel.clearSelection();
  doc=validateDocument(unbindDirectEdits(doc,next));
  // A preflight mesh is reusable only when the canonical committed document is identical.
  const exact=preflight&&JSON.stringify(doc)===JSON.stringify(next)?preflight:undefined;
  history=[...history.slice(0,historyIndex+1),doc].slice(-100);
  historyIndex=history.length-1;
  persistDocument();render();rebuild(exact);
}
function undoRedo(next:number):void{
  if(next<0||next>=history.length)return;
  historyPanel.clearSelection();
  historyIndex=next;doc=history[next];persistDocument();render();rebuild();
}
function setTool(tool:SketchTool):void{
  closeExtrude();
  activeTool=tool;canvas.setTool(tool);
  document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach(element=>{
    const active=element.dataset.tool===tool;
    element.classList.toggle("active",active);
    element.setAttribute("aria-pressed",String(active));
  });
  byId("sketch-context").textContent=tool==="centerRectangle"?"Centre rectangle":
    tool==="extrude"?"Extrude / Cut":tool==="line"?"Line / Polyline":
    tool.charAt(0).toUpperCase()+tool.slice(1);
  const hint:Record<SketchTool,string>={
    select:"Click to select · Ctrl+click to add/remove · drag to move · E to extrude",
    line:"Click vertices · click first point to close · Enter for open line",
    rectangle:"Drag corner to corner · hold Shift for a square",
    centerRectangle:"Drag outward from centre · hold Shift for a square",
    circle:"Click centre and drag for radius",
    polygon:"Click centre and drag · adjust sides and rotation above",
    slot:"Drag between end centres · set radius above",
    pan:"Drag to pan · wheel zooms at pointer",
    extrude:"Click a closed profile to extrude or cut"
  };
  byId("canvas-hint").textContent=hint[tool];
  renderToolOptions();closeMenu();
}
function getProfile(id:string|null):Profile|undefined{return doc.profiles.find(p=>p.id===id);}
function selectProfile(id:string|null,additive=false):void{
  selectedIds=nextSelection(selectedIds,id,additive);
  selectedId=selectedIds.at(-1)??null;
  if(extrudeTargets.length&&(
    extrudeTargets.length!==selectedIds.length||
    extrudeTargets.some(value=>!selectedIds.includes(value))))closeExtrude();
  render();
}
function render():void{
  selectedIds=selectedIds.filter(id=>Boolean(getProfile(id)));
  selectedId=selectedIds.at(-1)??null;
  canvas.setDocument(doc);canvas.setSelected(selectedId,selectedIds);
  byId("profile-count").textContent=String(doc.profiles.length)+" profiles";
  byId("feature-count").textContent=String(doc.features.length)+" operations";
  byId("selection-name").textContent=selectedIds.length>1?
    selectedIds.length+" profiles selected":getProfile(selectedId)?.kind||"Nothing selected";
  byId("selection-count").hidden=selectedIds.length<2;
  byId("selection-count").textContent=selectedIds.length+" selected";
  input("document-name").value=doc.name;
  button("undo").disabled=historyIndex===0;
  button("redo").disabled=historyIndex===history.length-1;
  byId("selection-bar").hidden=selectedIds.length===0;
  renderProfileList();renderProperties();renderHistory();parameterManager.render(doc);
}
function numField(label:string,value:number,onChange:(x:number)=>void):HTMLLabelElement{
  const wrap=document.createElement("label");wrap.className="field";
  const caption=document.createElement("span");caption.textContent=label;
  const box=document.createElement("input");box.type="number";box.step="any";box.value=String(value);
  box.setAttribute("aria-label",label);
  box.addEventListener("change",()=>{
    const number=Number(box.value);
    if(!Number.isFinite(number)){status("Enter a finite numerical value",true);render();return;}
    safe(()=>onChange(number));
  });
  wrap.append(caption,box);return wrap;
}
/** A formula is stored alongside its exact evaluated numeric value. */
function setBoundValue(target:string,raw:string,updated:(n:number)=>CadDocument):void{
  const expression=raw.trim();
  const value=numericExpression(expression,doc.parameters??[]);
  const bindings=(doc.bindings??[]).filter(b=>b.target!==target);
  if(!isNumericLiteral(expression))bindings.push({target,expression});
  change(validateDocument({...updated(value),bindings}));
}
function boundField(label:string,value:number,target:string,
  updated:(n:number)=>CadDocument):HTMLLabelElement{
  const wrap=document.createElement("label");wrap.className="field bound-field";
  const caption=document.createElement("span");caption.textContent=label;
  const box=document.createElement("input");box.type="text";box.inputMode="decimal";
  box.spellcheck=false;box.autocomplete="off";
  const binding=doc.bindings?.find(b=>b.target===target);
  box.value=binding?.expression??String(value);
  box.dataset.bindingTarget=target;
  box.dataset.expression=String(Boolean(binding));
  box.title=binding?"="+value+" mm · linked formula":"Exact number or parameter expression";
  box.setAttribute("aria-label",label);
  box.onchange=()=>safe(()=>setBoundValue(target,box.value,updated));
  wrap.append(caption,box);return wrap;
}
function boundProfileField(profile:Profile,key:string,label:string,value:number):HTMLLabelElement{
  return boundField(label,value,"profile:"+profile.id+":"+key,n=>({
    ...doc,profiles:doc.profiles.map(p=>p.id===profile.id?
      {...p,[key]:n} as Profile:p)
  }));
}
function renderProperties():void{
  const target=byId("inspector");target.replaceChildren();
  const p=getProfile(selectedId);
  if(!p){target.textContent="Select a sketch element to edit its exact parameters.";return;}
  if(selectedIds.length>1){
    target.textContent=selectedIds.length+
      " profiles selected · drag to move as a group, Ctrl+D to duplicate, Delete to remove, or E to extrude/cut together.";
    return;
  }
  const heading=document.createElement("strong");heading.textContent=p.kind+" · "+p.id;
  target.append(heading);
  const fields=document.createElement("div");fields.className="property-fields";
  const add=(key:string,value:number,label=key)=>{
    fields.append(boundProfileField(p,key,label,value));
  };
  switch(p.kind){
    case "rectangle":add("x",p.x,"Left X");add("y",p.y,"Bottom Y");add("width",p.width);add("height",p.height);break;
    case "circle":add("x",p.x,"Centre X");add("y",p.y,"Centre Y");add("radius",p.radius);break;
    case "arc":add("x",p.x,"Centre X");add("y",p.y,"Centre Y");add("radius",p.radius);add("start",p.start,"Start °");add("sweep",p.sweep,"CCW sweep °");break;
    case "polygon":add("x",p.x,"Centre X");add("y",p.y,"Centre Y");add("radius",p.radius);
      add("sides",p.sides);add("rotation",p.rotation,"Rotation °");break;
    case "slot":add("x1",p.x1,"Start X");add("y1",p.y1,"Start Y");add("x2",p.x2,"End X");
      add("y2",p.y2,"End Y");add("radius",p.radius);break;
    case "path":{
      p.points.forEach((v,i)=>{
        for(const axis of ["x","y"] as const){
          fields.append(boundField("P"+(i+1)+" "+axis.toUpperCase(),v[axis],
            "profile:"+p.id+":points."+i+"."+axis,n=>{
              const points=p.points.map((a,k)=>k===i?{...a,[axis]:n}:a);
              return {...doc,profiles:doc.profiles.map(q=>q.id===p.id?{...p,points}:q)};
            }));
        }
      });
      const toggle=document.createElement("button");toggle.className="button";
      toggle.textContent=p.closed?"Open polyline":"Close polyline";
      toggle.onclick=()=>safe(()=>change(updateProfile(doc,{...p,closed:!p.closed})));
      target.append(toggle);break;
    }
  }
  target.append(fields);
  const actions=document.createElement("div");actions.className="form-actions";
  for(const [name,fn] of [
    ["Extrude / Cut",()=>openExtrude(p.id)],
    ["Duplicate",()=>duplicateSelected()],
    ["Pattern…",()=>precisionPanel("grid")],
    ["Mirror…",()=>precisionPanel("mirror")],
    ["Offset…",()=>precisionPanel("offset")],
    ["Delete",()=>removeSelected()]
  ] as [string,()=>void][]){
    const b=document.createElement("button");b.className="button";b.textContent=name;b.onclick=fn;actions.append(b);
  }
  target.append(actions);
}
function renderProfileList():void{
  const target=byId("profile-list");target.replaceChildren();
  for(const p of doc.profiles){
    const row=document.createElement("button");
    row.className="profile-item"+(selectedIds.includes(p.id)?" selected":"");
    row.setAttribute("aria-pressed",String(selectedIds.includes(p.id)));
    row.textContent=(!isClosed(p)?"╱ ":"▭ ")+p.kind+" · "+p.id.slice(0,15);
    row.onclick=event=>selectProfile(p.id,event.ctrlKey||event.metaKey);target.append(row);
  }
  if(!doc.profiles.length)target.textContent="Empty sketch — draw a profile.";
}
function renderHistory():void{
  historyPanel.render(doc,historySnapshotDoc===doc?historyFrames:null);
}
/** Generate the exact post-feature B-rep thumbnails on demand, separately
 * from the primary Solid build. A blocked thumbnail request cannot blank
 * the main canvas or reset the camera. */
function ensureHistoryThumbnails():void{
  // The timeline is mounted before the initial solid build. Do not enqueue
  // history work that rebuild() will immediately invalidate; begin after
  // the authoritative main render completes.
  if(byId("preview").dataset.buildState!=="ready"||
    (!isLandscapeHistory()&&!byId<HTMLDetailsElement>("history-details").open)||
    !doc.features.length||historySnapshotDoc===doc||
    thumbnailsRequestedFor===doc)return;
  const snapshot=doc,token=++thumbnailToken;
  thumbnailsRequestedFor=snapshot;
  void kernel.build(snapshot,{includeHistory:true}).then(result=>{
    if(token!==thumbnailToken||doc!==snapshot)return;
    historyFrames=result.historyFrames;
    historySnapshotDoc=snapshot;
    renderHistory();
  }).catch(error=>{
    if(token!==thumbnailToken||doc!==snapshot)return;
    status("Feature thumbnail rendering failed: "+String(error),true);
  }).finally(()=>{
    if(thumbnailsRequestedFor===snapshot)thumbnailsRequestedFor=null;
  });
}
function updateFeature(feature:Feature):void{
  change(validateDocument({...doc,features:doc.features.map(f=>f.id===feature.id?feature:f)}));
}
function removeSelected():void {
  if(selectedIds.length===0)return;
  const removing=new Set(selectedIds);
  const next=validateDocument({
    ...doc,
    profiles:doc.profiles.filter(p=>!removing.has(p.id)),
    features:doc.features.filter(f=>!removing.has(f.profileId)),
    bindings:doc.bindings?.filter(b=>!([...removing].some(id=>
      b.target.startsWith("profile:"+id+":"))||
      doc.features.some(f=>removing.has(f.profileId)&&
        b.target.startsWith("feature:"+f.id+":"))))
  });
  selectedIds=[];selectedId=null;change(next);
}
function duplicateSelected():void {
  const profiles=selectedProfiles(doc,selectedIds);
  if(!profiles.length)return;
  const copies=profiles.map(p=>({...translate(p,5,5),id:newId("copy")}));
  const next=validateDocument({...doc,profiles:[...doc.profiles,...copies]});
  selectedIds=copies.map(p=>p.id);selectedId=selectedIds.at(-1)??null;
  change(next);
}
function rebuild(preflight?:KernelBuild):void {
  const n=++generation;
  ++previewToken;
  ++thumbnailToken;
  clearTimeout(previewTimer);
  clearTimeout(buildTimer);
  // Keep the last valid B-rep on screen during asynchronous regeneration.
  // Clearing committedBuild before a new result caused the empty flashes.
  const snapshot=doc;
  byId("preview").dataset.buildState="rebuilding";
  byId("preview").dataset.lastValidVisible=committedBuild?.mesh?"true":"false";
  status(snapshot.features.length?"Regenerating exact solid…":"Sketch ready · press E on a closed shape");
  buildTimer=setTimeout(async()=>{
    try{
      const result=preflight??await kernel.build(snapshot);
      if(n!==generation)return;
      lastStats=result.statistics;
      committedBuild=result;
      if(result.timing)byId("status").dataset.kernelTiming=JSON.stringify(result.timing);
      else delete byId("status").dataset.kernelTiming;
      setVolume(result.statistics?.volumeMm3??null);
      setFaceElevationsAll(snapshot.features.flatMap(f=>[f.z,f.z+f.depth]));
      if(extrudeTargets.length&&input("extrude-preview").checked){
        setCommittedPickMeshAll(result.mesh);
        scheduleOperationPreview();
      }else if(!byId("preview").dataset.historyFeatureId)
        showSolidMesh(withoutCylinderSeams(result.mesh,snapshot));
      byId("preview").dataset.buildState="ready";
      if(isLandscapeHistory()||byId<HTMLDetailsElement>("history-details").open)
        ensureHistoryThumbnails();
      if(result.statistics){
        byId("status").dataset.volumeMm3=String(result.statistics.volumeMm3);
        byId("status").dataset.solidCount=String(result.statistics.solidCount??0);
        byId("status").dataset.boundsMm=JSON.stringify(result.statistics.boundsMm);
      }else{
        delete byId("status").dataset.volumeMm3;
        delete byId("status").dataset.solidCount;
        delete byId("status").dataset.boundsMm;
      }
      status(result.mesh?"Exact solid generated · "+result.statistics?.volumeMm3.toFixed(3)+" mm³":
        "Sketch ready · press E on a closed shape");
    }catch(error){
      if(n!==generation)return;
      // An invalid edit does not erase the last successfully rendered solid.
      byId("preview").dataset.buildState="stale";
      byId("preview").dataset.lastValidVisible=committedBuild?.mesh?"true":"false";
      status("CAD rebuild failed · showing last valid solid: "+String(error),true);
    }
  },180);
}
function renderToolOptions():void {
  const panel=byId("shape-options");panel.replaceChildren();
  if(activeTool!=="polygon"&&activeTool!=="slot"&&activeTool!=="line"){panel.hidden=true;return;}
  panel.hidden=false;
  if(activeTool==="line"){
    panel.append(textNode("Line / polyline"));
    const finish=document.createElement("button");finish.textContent="Finish open";
    finish.onclick=()=>canvas.finishLine(false);
    const close=document.createElement("button");close.textContent="Close outline";
    close.onclick=()=>canvas.finishLine(true);
    panel.append(finish,close);return;
  }
  if(activeTool==="slot"){
    panel.append(textNode("Slot radius (mm)"));
    panel.append(numField("Radius",slotRadius,n=>{
      if(!(n>0))throw new Error("Radius must be positive");
      slotRadius=n;canvas.setSlotRadius(n);
    }));
  }
  if(activeTool==="polygon"){
    panel.append(textNode("Polygon"));
    panel.append(numField("Sides (3–64)",prefs.polygon.sides,n=>{
      prefs=validatePreferences({...prefs,polygon:{...prefs.polygon,sides:n}});
      persistPreferences();renderToolOptions();
    }));
    panel.append(numField("Rotation °",prefs.polygon.rotation,n=>{
      prefs=validatePreferences({...prefs,polygon:{...prefs.polygon,rotation:n}});
      persistPreferences();
    }));
  }
}
function textNode(text:string):HTMLElement{
  const el=document.createElement("strong");el.textContent=text;return el;
}
function restoreCommittedPreview():void {
  const host=byId("preview");
  if(host.dataset.historyFeatureId)return;
  delete host.dataset.cutToolVolumeMm3;
  delete host.dataset.cutRemovedVolumeMm3;
  delete host.dataset.cutToolBoundsMm;
  byId("cut-tool-metrics").hidden=true;
  delete host.dataset.previewState;
  delete host.dataset.previewVolumeMm3;
  delete host.dataset.previewOperation;
  byId("solid-preview-status").hidden=true;
  if(committedBuild)
    showSolidMesh(withoutCylinderSeams(committedBuild.mesh,doc),{preserveCamera:true});
  setVolume(committedBuild?.statistics?.volumeMm3??null);
  // If a rebuild has not returned, keep displaying the previous valid mesh.
}
function closeExtrude():void {
  ++extrudeCommitToken;
  button("apply-extrude").disabled=false;
  extrudeCursor=null;
  ++previewToken;
  clearTimeout(previewTimer);
  extrudeTarget=null;
  extrudeTargets=[];
  byId("extrude-flyout").hidden=true;
  hideSurfaceContext();
  canvas.setExtrudeHandle(null);
  restoreCommittedPreview();
}
function throughAllBounds():[number,number] {
  if(lastStats)return [lastStats.boundsMm[0][2]-1,lastStats.boundsMm[1][2]+1];
  if(doc.features.length){
    const ends=doc.features.flatMap(f=>[f.z,f.z+f.depth]);
    return [Math.min(...ends)-1,Math.max(...ends)+1];
  }
  return [-1,9];
}
function extrusionNumbers():{z:number,depth:number}{
  return {z:numericExpression(input("extrude-z").value,doc.parameters??[]),
    depth:numericExpression(input("extrude-depth").value,doc.parameters??[])};
}
function resolveMode(): "add" | "cut" {
  const manual=select("extrude-mode").value;
  if(manual==="add"||manual==="cut")return manual;
  return suggestGroupOperation(doc,extrudeTargets);
}
function positionExtrudeMenu():void {
  if(!extrudeTargets.length)return;
  const flyout=byId("extrude-flyout");
  if(flyout.hidden)return;
  const viewport=canvas.getViewport();
  const cursor=extrudeCursor??canvas.getSelectedPoint()??{x:viewport.width/2,y:viewport.height/2};
  // A bottom history timeline reduces the available Sketch height. Instead
  // of shifting the popup away from its initiating cursor, constrain its
  // interior height and allow internal scrolling. This also handles laptops
  // with unusually short viewports without spilling over another panel.
  const below=viewport.height-cursor.y-8;
  const above=cursor.y-8;
  flyout.style.maxHeight=Math.max(160,Math.min(viewport.height-16,
    Math.max(below,above)))+"px";
  flyout.style.overflowY="auto";
  const result=placeExtrudeMenu({
    viewport,cursor,
    popup:{width:flyout.offsetWidth||258,height:flyout.offsetHeight||315},
    arrow:canvas.getExtrudeArrowScreen()
  });
  flyout.style.left=result.x+"px";
  flyout.style.top=result.y+"px";
  flyout.dataset.placementCorner=result.corner;
  flyout.dataset.arrowAvoidancePx=String(result.arrowAvoidancePx);
  delete flyout.dataset.majorGridPixels;
  delete flyout.dataset.placementSide;
}
/** A face pick references the committed solid, not any pending preview mesh. */
function fillFocusedFieldFromFace(z:number|null):void {
  if(!extrudeTargets.length||byId("extrude-flyout").hidden)return;
  if(z===null){
    status("Click a flat horizontal face of the committed solid to pick its Z elevation",true);
    return;
  }
  const field=input(facePickField==="z"?"extrude-z":"extrude-depth");
  if(facePickField==="z"){
    field.value=String(z);
  }else{
    let start:number;
    try{start=numericExpression(input("extrude-z").value,doc.parameters??[]);}
    catch{status("Enter a valid Start Z before picking target Depth",true);return;}
    const signed=depthToFace(start,z);
    if(signed===0){
      status("Target face is level with Start Z: depth cannot be zero",true);return;
    }
    field.value=String(signed);
  }
  input("extrude-through").checked=false;
  let depth=0;
  try{depth=numericExpression(input("extrude-depth").value,doc.parameters??[]);}
  catch{/* Retain last valid arrow while the text expression is being edited. */}
  if(extrudeTarget&&Number.isFinite(depth)&&depth!==0)
    canvas.setExtrudeHandle({id:extrudeTarget,depth});
  const host=byId("preview");
  host.dataset.lastPickedFaceZ=String(z);
  host.dataset.lastPickedField=facePickField;
  status(facePickField==="z"?"Start Z set to "+z+" mm":
    "Depth set to "+field.value+" mm (relative to Start Z)");
  positionExtrudeMenu();
  scheduleOperationPreview();
  field.focus({preventScroll:true});
}
/** Cursor-adjacent label for the committed Solid face/vertex target. */
function updateSurfaceLabel(target:SurfaceTarget|null,pointer:{x:number,y:number}):void{
  const tag=byId("face-target-label");
  if(!target){
    tag.hidden=true;
    delete byId("preview").dataset.hoverLabel;
    return;
  }
  const armed=extrudeTargets.length?facePickField:null;
  const start=Number(input("extrude-z").value);
  const label=formatSurfaceTarget(target,armed,Number.isFinite(start)?start:0);
  if(!label){tag.hidden=true;return;}
  tag.textContent=label;
  tag.hidden=false;
  byId("preview").dataset.hoverLabel=label;
  const parent=byId("preview").parentElement!.getBoundingClientRect();
  const x=pointer.x-parent.left+13,y=pointer.y-parent.top+14;
  tag.style.left=Math.max(7,Math.min(parent.width-195,x))+"px";
  tag.style.top=Math.max(47,Math.min(parent.height-35,y))+"px";
}
function hideSurfaceContext():void{
  byId("face-context-menu").hidden=true;
  contextSurface=null;contextFeatureId=null;
}
function showSurfaceContext(target:SurfaceTarget|null,pointer:{x:number,y:number}):void{
  hideSurfaceContext();
  if(!target)return;
  if(target.z!==null)lastSurfaceZ=target.z;
  contextSurface=target;
  const panel=byId("face-context-menu");
  panel.replaceChildren();
  const title=document.createElement("div");
  title.className="face-context-title";
  title.textContent=formatSurfaceTarget(target,null,0);
  panel.append(title);
  const hasProfile=extrudeTargets.length>0||selectedIds.length>0;
  const action=(name:string,enabled:boolean,run:()=>void)=>{
    const btn=document.createElement("button");
    btn.type="button";btn.role="menuitem";btn.textContent=name;
    btn.disabled=!enabled;btn.dataset.faceAction=name;
    btn.onclick=()=>{hideSurfaceContext();run();};
    panel.append(btn);
  };
  action("Latch Start Z",target.z!==null&&hasProfile,()=>{
    if(!extrudeTargets.length)openExtrude();
    facePickField="z";
    fillFocusedFieldFromFace(target.z);
  });
  action("Latch Depth",target.z!==null&&hasProfile,()=>{
    if(!extrudeTargets.length)openExtrude();
    facePickField="depth";
    fillFocusedFieldFromFace(target.z);
  });
  const feature=featureForSurface(doc,target);
  let deletable=false;
  if(feature){
    try{
      validateDocument({...doc,features:doc.features.filter(f=>f.id!==feature.id)});
      deletable=true;
    }catch{deletable=false;}
  }
  contextFeatureId=deletable&&feature?feature.id:null;
  action("Delete Feature",deletable&&feature!==null,()=>{
    if(!feature)return;
    safe(()=>{
      const next=validateDocument({...doc,features:doc.features.filter(f=>f.id!==feature.id)});
      closeExtrude();
      change(next);
      status("Deleted feature "+feature.id+" · Undo restores it");
    });
  });
  if(!feature){
    const note=document.createElement("small");
    note.className="face-context-note";
    note.textContent="Delete unavailable: no uniquely identified source feature";
    panel.append(note);
  }
  const rect=byId("preview").parentElement!.getBoundingClientRect();
  panel.style.left=Math.max(8,Math.min(rect.width-230,pointer.x-rect.left))+"px";
  panel.style.top=Math.max(48,Math.min(rect.height-176,pointer.y-rect.top))+"px";
  panel.hidden=false;
  byId("preview").dataset.contextTargetKind=target.kind;
  if(contextFeatureId)byId("preview").dataset.contextFeatureId=contextFeatureId;
  else delete byId("preview").dataset.contextFeatureId;
}
function previewError(error:unknown):void {
  const label=byId("extrude-preview-error");
  label.hidden=false;
  label.textContent=error instanceof Error?error.message:String(error);
}
function scheduleOperationPreview():void {
  const token=++previewToken;
  clearTimeout(previewTimer);
  const error=byId("extrude-preview-error");
  error.hidden=true;error.textContent="";
  if(!extrudeTargets.length||!input("extrude-preview").checked){
    restoreCommittedPreview();
    return;
  }
  const host=byId("preview");
  const label=byId("solid-preview-status");
  label.hidden=false;label.textContent="CALCULATING PREVIEW…";
  host.dataset.previewState="loading";
  delete host.dataset.previewVolumeMm3;
  delete host.dataset.previewOperation;
  const source=doc,ids=[...extrudeTargets],mode=resolveMode();
  let z=NaN,depth=NaN;
  try{({z,depth}=extrusionNumbers());}
  catch{/* Show validation in provisional preview, never mutate the document. */}
  previewTimer=setTimeout(async()=>{
    if(token!==previewToken)return;
    let candidate:CadDocument;
    try{
      candidate=documentWithExtrusions(source,ids,mode,z,depth);
    }catch(e){
      if(token===previewToken){restoreCommittedPreview();previewError(e);}
      return;
    }
    // A single in-flight preview plus debouncing prevents unbounded worker queues
    // during continuous dragging. Only the newest request is ever displayed.
    if(previewInFlight)return;
    previewInFlight=true;
    try{
      const pendingIds=candidate.features.slice(source.features.length).map(f=>f.id);
      const result=await kernel.build(candidate,{cutToolFeatureIds:mode==="cut"?pendingIds:[]});
      if(token!==previewToken||doc!==source||!extrudeTargets.length||!input("extrude-preview").checked)return;
      showSolidMesh(withoutCylinderSeams(result.mesh,candidate),{pending:mode,preserveCamera:true,
        cutTool:result.cutTool?.mesh});
      setVolume(result.statistics?.volumeMm3??null,true);
      host.dataset.previewState="ready";
      host.dataset.previewOperation=mode;
      if(result.statistics)host.dataset.previewVolumeMm3=String(result.statistics.volumeMm3);
      const metrics=byId("cut-tool-metrics");
      if(mode==="cut"&&result.cutTool&&result.statistics&&lastStats){
        const full=result.cutTool.statistics.volumeMm3;
        const removed=Math.max(0,lastStats.volumeMm3-result.statistics.volumeMm3);
        host.dataset.cutToolVolumeMm3=String(full);
        host.dataset.cutRemovedVolumeMm3=String(removed);
        host.dataset.cutToolBoundsMm=JSON.stringify(result.cutTool.statistics.boundsMm);
        metrics.textContent="Red tool: "+full.toFixed(2)+" mm³ · Material removed: "+
          removed.toFixed(2)+" mm³ · Overshoot shown";
        metrics.hidden=false;
      }else{
        delete host.dataset.cutToolVolumeMm3;
        delete host.dataset.cutRemovedVolumeMm3;
        delete host.dataset.cutToolBoundsMm;
        metrics.hidden=true;
      }
      label.hidden=false;
      label.textContent="PREVIEW · "+mode.toUpperCase()+" · NOT APPLIED";
    }catch(e){
      if(token===previewToken){
        restoreCommittedPreview();
        previewError("Preview failed: "+String(e));
      }
    }finally{
      previewInFlight=false;
      if(token!==previewToken&&extrudeTargets.length&&input("extrude-preview").checked){
        scheduleOperationPreview();
      }
    }
  },250);
}
function updateExtrudeMode():void {
  if(!extrudeTarget)return;
  const mode=resolveMode();
  const autoOption=select("extrude-mode").options[0];
  autoOption.textContent="Auto → "+(mode==="cut"?"Cut":"Add");
  const thru=input("extrude-through");
  const hadThrough=thru.checked;
  thru.disabled=mode!=="cut"||doc.features.length===0;
  if(thru.disabled){
    thru.checked=false;
    if(hadThrough){
      input("extrude-z").value="0";
      input("extrude-depth").value="8";
    }
  }
  if(mode==="cut"&&doc.features.length&&!thru.checked){
    const [lo,hi]=throughAllBounds();
    const remembered=prefs.rememberSurfaces?lastSurfaceZ:null;
    if(remembered!==null&&remembered>=lo&&remembered<=hi){
      input("extrude-z").value=String(remembered);
      input("extrude-depth").value=String(
        remembered>lo?lo-remembered:hi-remembered);
    }else{
      input("extrude-z").value=String(lo);
      input("extrude-depth").value=String(hi-lo);
    }
    thru.checked=true;
  }
  canvas.setExtrudeHandle({id:extrudeTarget,depth:Number(input("extrude-depth").value)||8});
  positionExtrudeMenu();
  scheduleOperationPreview();
}
function openExtrude(id?:string,operation?:"add"|"cut",at?:Point2):void {
  const ids = id ? (selectedIds.includes(id) ? [...selectedIds] : [id]) : [...selectedIds];
  if(!ids.length){
    setTool("extrude");status("Click a closed shape to extrude or cut");
    return;
  }
  historyPanel.clearSelection();
  const targets=selectedProfiles(doc,ids);
  if(targets.length!==ids.length||targets.some(p=>!isClosed(p))){
    status("Only closed, valid sketch profiles can be extruded. Close any open lines first.",true);
    return;
  }
  closeMenu();
  // Close a prior flyout to cancel any pending preview and restore the base mesh.
  closeExtrude();
  selectedIds=ids;selectedId=id??ids.at(-1)??null;
  activeTool="extrude";
  canvas.setTool("extrude");
  document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach(el=>
    el.classList.toggle("active",el.dataset.tool==="extrude"));
  extrudeTargets=ids;
  extrudeTarget=selectedId;
  // Snapshot the cursor when E opens. Later Solid clicks never move the popup.
  extrudeCursor=at??canvas.getLastPointerScreen()??canvas.getSelectedPoint();
  canvas.setSelected(selectedId,selectedIds);
  const flyout=byId("extrude-flyout");
  flyout.hidden=false;
  byId("extrude-target").textContent=ids.length>1?
    ids.length+" profiles selected":targets[0].kind+" · "+ids[0].slice(0,12);
  select("extrude-mode").value=operation||"auto";
  const remembered=prefs.rememberSurfaces&&lastSurfaceZ!==null&&
    doc.features.some(f=>Math.abs(f.z-lastSurfaceZ!)<.001||
      Math.abs(f.z+f.depth-lastSurfaceZ!)<.001)?lastSurfaceZ:0;
  input("extrude-z").value=String(remembered);
  input("extrude-depth").value="8";
  input("extrude-through").checked=false;
  input("extrude-preview").checked=previewEnabled;
  updateExtrudeMode();
  render();
  facePickField="depth";
  input("extrude-depth").focus();
}
async function applyExtrude():Promise<void> {
  const apply=button("apply-extrude");
  if(!extrudeTargets.length||apply.disabled)return;
  const snapshot=doc,mode=resolveMode(),token=++extrudeCommitToken;
  const zExpr=input("extrude-z").value.trim(),depthExpr=input("extrude-depth").value.trim(),ids=[...extrudeTargets];
  try{
    const {z,depth}=extrusionNumbers();
    const result=documentWithExtrusions(snapshot,ids,mode,z,depth);
    const newFeatures=result.features.slice(snapshot.features.length),bindings=[...(result.bindings??[])];
    for(const feature of newFeatures){
      if(!isNumericLiteral(zExpr))bindings.push({target:"feature:"+feature.id+":z",expression:zExpr});
      if(!isNumericLiteral(depthExpr))bindings.push({target:"feature:"+feature.id+":depth",expression:depthExpr});
    }
    const bound=validateDocument({...result,bindings});
    apply.disabled=true;clearTimeout(previewTimer);++previewToken;
    status("Checking exact solid before committing…");
    const evaluated=await kernel.build(bound);
    if(token!==extrudeCommitToken||doc!==snapshot)return;
    if(input("extrude-z").value.trim()!==zExpr||input("extrude-depth").value.trim()!==depthExpr||
      resolveMode()!==mode||JSON.stringify(extrudeTargets)!==JSON.stringify(ids)){
      status("Extrusion changed during validation; apply again",true);return;
    }
    if(!evaluated.mesh||!evaluated.statistics||!Number.isFinite(evaluated.statistics.volumeMm3)||evaluated.statistics.volumeMm3<=0)
      throw new Error("Kernel did not return a positive-volume solid");
    closeExtrude();
    change(bound,evaluated);setTool("select");
  }catch(error){
    if(token===extrudeCommitToken){restoreCommittedPreview();previewError(error);status("Operation refused: "+String(error),true);}
  }finally{if(token===extrudeCommitToken)apply.disabled=false;}
}
function toggleDetails(id:string):void{byId<HTMLDetailsElement>(id).open=true;closeMenu();}
function download(blob:Blob,filename:string):void {
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");a.href=url;a.download=filename;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function filename():string{return doc.name.toLowerCase().replace(/[^a-z0-9_-]+/g,"-").replace(/^-|-$/g,"")||"part";}
function saveProject():void{
  download(new Blob([JSON.stringify(doc,null,2)],{type:"application/json"}),filename()+".flatcad.json");
  status("Editable native project downloaded");
}
function newProject():void {
  lastSurfaceZ=null;
  selectedIds=[];selectedId=null;closeExtrude();
  change({schemaVersion:2,name:"Untitled part",units:"mm",profiles:[],features:[]});
  setTool("select");
}
async function openProject(file:File):Promise<void>{
  if(file.size>2_000_000)throw new Error("Project exceeds 2 MB");
  const loaded=validateDocument(JSON.parse(await file.text()));
  historyPanel.clearSelection();
  doc=loaded;history=[doc];historyIndex=0;selectedIds=[];selectedId=null;lastSurfaceZ=null;
  persistDocument();closeExtrude();render();rebuild();
  status("Project loaded · "+doc.profiles.length+" profiles");
}
async function exportStep():Promise<void>{
  if(!doc.features.length){status("Extrude at least one profile first",true);return;}
  const snapshot=doc;status("Exporting exact STEP geometry…");
  try{
    const blob=await kernel.exportSTEP(snapshot);
    if(blob.size<100)throw new Error("STEP export returned an empty or invalid file");
    download(blob,filename()+".step");status("STEP exported · independent reader qualification remains required");
  }catch(error){status("STEP export failed: "+String(error),true);}
}
/** Optional precision dialog; preserves the accepted sketch and floating-view controls. */
const precisionDialog=document.createElement("dialog");
precisionDialog.id="precision-dialog";precisionDialog.className="settings-dialog";
precisionDialog.setAttribute("aria-label","Precision fabrication");
document.body.append(precisionDialog);
precisionDialog.addEventListener("close",()=>{if(!precisionDialog.open)canvas.setRegionPreview([]);});
function precisionPanel(mode:"grid"|"radial"|"mirror"|"offset"|"region"|"specimen"|"arc"|"tangent"|"line-edit"):void{
  closeExtrude();
  const snapshot=doc,ids=[...selectedIds];
  const title={grid:"Rectangular pattern",radial:"Circular placement pattern",mirror:"Mirror copy",offset:"Offset copy",region:"First plate with holes",specimen:"Engineering specimens",arc:"Circular arc",tangent:"Tangent arc from line","line-edit":"Align / trim / extend line"}[mode];
  const explanation={grid:"Create independent copies; pitch is in XY millimetres.",radial:"Rotate centre positions around the datum; profile orientations stay unchanged.",mirror:"Reflect a copy across x = datum or y = datum.",offset:"Square-corner rectangle, circle or slot offset; original retained.",region:"Select separated or nested circles and rectangles. Even/odd filling; crossing/touching contours refused. New first solid only; kernel checked before commit.",specimen:"Load an editable example as one undoable change. Current project is replaced only after kernel reference checks.",arc:"Exact open circular arc, CCW from start angle. It is not an extrudable region.",tangent:"Select one two-point line. Positive turn bends left, negative turn right; creates an independent arc.","line-edit":"For parallel, perpendicular or trim/extend, Ctrl-select the reference first and target second. Moves one endpoint; no persistent constraint."}[mode];
  precisionDialog.replaceChildren();
  const head=document.createElement("div");head.className="dialog-head";
  const heading=document.createElement("strong");heading.textContent=title;head.append(heading);
  const form=document.createElement("form");form.className="dialog-scroll";
  const description=document.createElement("p");description.textContent=explanation;form.append(description);
  const fields=new Map<string,HTMLInputElement>();
  const field=(name:string,value:number,step="any")=>{
    const label=document.createElement("label");label.className="field";label.textContent=name;
    const el=document.createElement("input");el.type="number";el.required=true;el.step=step;el.value=String(value);el.setAttribute("aria-label",name);
    fields.set(name,el);label.append(el);form.append(label);
  };
  const choices=document.createElement("select");choices.setAttribute("aria-label",mode==="specimen"?"Specimen":mode==="tangent"?"Line endpoint":mode==="line-edit"?"Line operation":"Mirror axis");
  const specimens=mode==="specimen"?engineeringSpecimens():[];
  const info=document.createElement("p");info.className="navigation-hint";
  if(mode==="grid"){field("Columns",3,"1");field("Rows",2,"1");field("X pitch (mm)",20);field("Y pitch (mm)",20);}
  if(mode==="radial"){field("Positions",6,"1");field("Datum X (mm)",0);field("Datum Y (mm)",0);}
  if(mode==="mirror"){
    choices.add(new Option("x = datum (vertical axis)","x"));choices.add(new Option("y = datum (horizontal axis)","y"));form.append(choices);field("Datum (mm)",0);
  }
  if(mode==="offset")field("Signed offset (mm)",1);
  const endpoint=document.createElement("select");endpoint.setAttribute("aria-label","Moving endpoint");
  endpoint.add(new Option("End","end"));endpoint.add(new Option("Start","start"));
  if(mode==="arc"){field("Centre X (mm)",0);field("Centre Y (mm)",0);field("Radius (mm)",10);field("Start angle (°)",0);field("CCW sweep (°)",90);}
  if(mode==="tangent"){choices.add(new Option("Line end","end"));choices.add(new Option("Line start","start"));form.append(choices);field("Radius (mm)",10);field("Signed turn (°)",90);}
  if(mode==="line-edit"){
    for(const [value,label] of [["horizontal","Horizontal"],["vertical","Vertical"],["parallel","Parallel"],["perpendicular","Perpendicular"],["trim-extend","Trim / extend to reference"]])
      choices.add(new Option(label,value));
    form.append(choices,endpoint);
  }
  if(mode==="region"){
    field("Start Z (mm)",0);field("Depth (mm)",5);
    try{const preview=plateRegion(snapshot,ids,0,1);canvas.setRegionPreview(ids);
      info.textContent="Selected even/odd region · "+preview.solidCount+" solid component(s) · "+preview.volume.toFixed(3)+" mm²";
    }catch(error){canvas.setRegionPreview([]);info.textContent=String(error);}
    form.append(info);
  }
  if(mode==="specimen"){
    for(const s of specimens)choices.add(new Option(s.name,s.id));
    const describe=()=>{const s=specimens.find(v=>v.id===choices.value);info.textContent=s?s.description+" · reference volume "+s.volume.toFixed(3)+" mm³":"";};
    choices.onchange=describe;form.append(choices,info);describe();
  }
  const error=document.createElement("div");error.className="validation-error";error.setAttribute("role","alert");form.append(error);
  const footer=document.createElement("div");footer.className="form-actions";
  const cancel=document.createElement("button");cancel.type="button";cancel.className="button";cancel.textContent="Cancel";
  const apply=document.createElement("button");apply.type="submit";apply.className="button primary";apply.textContent="Apply";apply.id="precision-apply";
  cancel.onclick=()=>precisionDialog.close();footer.append(cancel,apply);form.append(footer);
  const number=(name:string)=>{const el=fields.get(name)!;if(!el.value.trim()||!Number.isFinite(el.valueAsNumber))throw new Error("Invalid "+name);return el.valueAsNumber;};
  form.onsubmit=async event=>{
    event.preventDefault();if(apply.disabled)return;error.textContent="";
    try{
      if(doc!==snapshot)throw new Error("Document changed; reopen the precision command");
      if(mode==="specimen"||mode==="region"){
        const candidate=mode==="region"?plateRegion(snapshot,ids,number("Start Z (mm)"),number("Depth (mm)")):
          specimens.find(s=>s.id===choices.value)!;
        apply.disabled=true;
        const result=await kernel.build(candidate.document);
        if(!precisionDialog.open||!form.isConnected||doc!==snapshot)return;
        checkReference(result.statistics,candidate.volume,candidate.bounds,"solidCount" in candidate?candidate.solidCount:1);
        selectedIds=[];selectedId=null;lastSurfaceZ=null;
        change(candidate.document,result);setTool("select");
      }else if(mode==="arc"||mode==="tangent"){
        if(mode==="tangent"&&ids.length!==1)throw new Error("Select one standalone line");
        const arc:Profile=mode==="arc"?{id:newId("arc"),kind:"arc",x:number("Centre X (mm)"),y:number("Centre Y (mm)"),radius:number("Radius (mm)"),start:normalizeAngle(number("Start angle (°)")),sweep:number("CCW sweep (°)")}:
          tangentArc(snapshot.profiles.find(p=>p.id===ids[0]),choices.value==="start"?"start":"end",number("Radius (mm)"),number("Signed turn (°)"));
        const next=appendProfile(snapshot,arc);
        selectedIds=[arc.id];selectedId=arc.id;change(next);setTool("select");
      }else if(mode==="line-edit"){
        change(editLine(snapshot,ids,choices.value as Parameters<typeof editLine>[2],endpoint.value==="start"?"start":"end"));setTool("select");
      }else{
        const op:Pattern=mode==="grid"?{kind:"grid",columns:number("Columns"),rows:number("Rows"),dx:number("X pitch (mm)"),dy:number("Y pitch (mm)")}:
          mode==="radial"?{kind:"radial",count:number("Positions"),cx:number("Datum X (mm)"),cy:number("Datum Y (mm)")}:
          mode==="mirror"?{kind:"mirror",axis:choices.value==="x"?"x":"y",at:number("Datum (mm)")}:
          {kind:"offset",distance:number("Signed offset (mm)")};
        const result=precisionCopies(snapshot,ids,op);
        selectedIds=result.ids;selectedId=selectedIds.at(-1)??null;
        change(result.document);
      }
      precisionDialog.close();
    }catch(e){if(form.isConnected)error.textContent=e instanceof Error?e.message:String(e);}
    finally{apply.disabled=false;}
  };
  precisionDialog.append(head,form);precisionDialog.showModal();
}
function exportSketch(kind:"svg"|"dxf"|"summary"):void{
  safe(()=>{
    const contents=kind==="svg"?sketchSVG(doc):kind==="dxf"?sketchDXF(doc):dimensionSummary(doc);
    download(new Blob([contents],{type:kind==="svg"?"image/svg+xml":kind==="dxf"?"application/dxf":"application/json"}),
      filename()+(kind==="summary"?".dimensions.json":".sketch."+kind));
    status("Authored sketch / dimensions exported · not manufacturing contours");
  });
}

const MENU:Record<string,[string,string][]> = {
 file:[["New project","file.new"],["Open project…","file.open"],["Save native project","file.save"],["Export STEP","file.step"],["Engineering specimens…","precision.specimen"],["Export sketch SVG","file.svg"],["Export sketch DXF","file.dxf"],["Import DXF sketch…","file.dxf.import"],["Export dimension summary","file.summary"]],
 sketch:[["Select","tool.select"],["Line / polyline","tool.line"],["Rectangle","tool.rectangle"],
   ["Centre rectangle","tool.centerRectangle"],["Circle","tool.circle"],["Regular polygon","tool.polygon"],
   ["Slot","tool.slot"],["Circular arc…","precision.arc"],["Tangent arc…","precision.tangent"],["Align / trim / extend line…","precision.line-edit"],["Finish open line","line.finish"],["Close line outline","line.close"],
   ["Duplicate selected","edit.duplicate"],["Cycle selection at last pointer","edit.cycle"],["Delete selected","edit.delete"],["Exact properties","view.properties"],["Rectangular pattern…","precision.grid"],["Circular placement pattern…","precision.radial"],["Mirror copy…","precision.mirror"],["Offset copy…","precision.offset"]],
 model:[["Extrude / Cut (Auto)","feature.extrude"],["Add extrusion","model.add"],
   ["Subtract extrusion","model.cut"],["Feature history","view.history"],
   ["Named parameters…","dialog.parameters"],["First plate with holes…","precision.region"],["Restart CAD kernel","model.kernel.restart"]],
 view:[["Pan","tool.pan"],["Fit Solid View","view.fit"],["Grid and snapping…","dialog.grid"],["Profile list","view.profiles"],
   ["Properties","view.properties"],["History","view.history"],
   ["New floating view","view.float.new"],["Close floating views","view.float.close"],
   ["Show tiled Solid","view.solid.show"],["Hide tiled Solid","view.solid.hide"],
   ["Float solid (replace tile)","view.float"],["Dock solid","view.dock"],["Current solid","view.now"]],
 layout:[["Workspace tiles…","dialog.layout"],["Float solid","view.float"],["Dock solid","view.dock"],
   ["Show tiled Solid","view.solid.show"],["Hide tiled Solid","view.solid.hide"]],
 render:[["Effects and antialiasing…","dialog.render"],["Toggle ambient occlusion","render.toggle-ao"]],
 keybinds:[["View / reassign all…","dialog.shortcuts"],
   ...Object.entries(ACTION_LABELS).map(([action,label]):[string,string]=>
     [label,"keybind.reassign."+action])],
 settings:[["Keyboard shortcuts…","dialog.shortcuts"],["Grid and snapping…","dialog.grid"],
   ["Sketch text…","dialog.text"],
   ["CAD navigation controls…","dialog.navigation"],
   ["Toggle remember mouse surfaces","prefs.remember"],
   ["Export settings JSON","prefs.export"],["Import settings JSON","prefs.import"],["Reset settings","prefs.reset"]]
};
function closeMenu():void{activeMenu=null;byId("menu-popover").hidden=true;}
function openMenu(name:string):void{
  if(activeMenu===name){closeMenu();return;}
  activeMenu=name;const panel=byId("menu-popover");panel.replaceChildren();
  panel.classList.toggle("keybinds-popover",name==="keybinds");
  const anchor=document.querySelector<HTMLElement>('[data-menu="'+name+'"]');
  for(const [label,action] of MENU[name]||[]){
    const b=document.createElement("button");
    b.dataset.command=action;b.setAttribute("role","menuitem");
    b.textContent=label;
    const keybindAction=action.startsWith("keybind.reassign.")
      ?action.slice("keybind.reassign.".length) as ShortcutAction
      :action as ShortcutAction;
    const chord=prefs.shortcuts[keybindAction];
    if(chord){
      const hint=document.createElement("span");hint.textContent=displayShortcut(chord);hint.className="menu-shortcut";b.append(hint);
    }
    b.onclick=()=>{closeMenu();command(action);};
    panel.append(b);
  }
  panel.hidden=false;
  // A near-right-edge menu must not extend beyond the topbar/viewport.
  // Measure after contents are mounted; no extra layout or new menu surface.
  if(anchor)panel.style.left=Math.max(0,Math.min(anchor.offsetLeft,
    (panel.parentElement?.clientWidth??0)-panel.getBoundingClientRect().width))+"px";
}
function command(action:string):void{
  if(action.startsWith("keybind.reassign.")){
    const binding=action.slice("keybind.reassign.".length) as ShortcutAction;
    if(Object.prototype.hasOwnProperty.call(ACTION_LABELS,binding))showShortcuts(binding);
    return;
  }
  if(action.startsWith("tool.")){setTool(action.slice(5) as SketchTool);return;}
  switch(action){
    case "feature.extrude":openExtrude();break;
    case "model.add":openExtrude(undefined,"add");break;
    case "model.cut":openExtrude(undefined,"cut");break;
    case "model.kernel.restart":closeExtrude();kernel.restart();rebuild();break;
    case "edit.delete":safe(removeSelected);break;
    case "edit.duplicate":safe(duplicateSelected);break;
    case "edit.cycle":{
      const id=canvas.cycleHit();if(id){closeExtrude();selectedIds=[id];selectedId=id;render();}
      else status("Point at overlapping sketch geometry first",true);
      break;
    }
    case "edit.undo":undoRedo(historyIndex-1);break;
    case "edit.redo":undoRedo(historyIndex+1);break;
    case "line.finish":canvas.finishLine(false);break;
    case "line.close":canvas.finishLine(true);break;
    case "view.properties":toggleDetails("properties-details");break;
    case "view.profiles":toggleDetails("profiles-details");break;
    case "view.history":toggleDetails("history-details");break;
    case "view.fit":preview?.fitView();break;
    case "file.new":newProject();break;
    case "file.open":input("project-input").click();break;
    case "file.save":saveProject();break;
    case "file.step":void exportStep();break;
    case "file.svg":exportSketch("svg");break;
    case "file.dxf":exportSketch("dxf");break;
    case "file.dxf.import":input("dxf-input").click();break;
    case "file.summary":exportSketch("summary");break;
    case "precision.grid":precisionPanel("grid");break;
    case "precision.radial":precisionPanel("radial");break;
    case "precision.mirror":precisionPanel("mirror");break;
    case "precision.offset":precisionPanel("offset");break;
    case "precision.arc":precisionPanel("arc");break;
    case "precision.tangent":precisionPanel("tangent");break;
    case "precision.line-edit":precisionPanel("line-edit");break;
    case "precision.region":precisionPanel("region");break;
    case "precision.specimen":precisionPanel("specimen");break;
    case "dialog.shortcuts":showShortcuts();break;
    case "dialog.grid":showGrid();break;
    case "dialog.navigation":showNavigation();break;
    case "dialog.text":showTextSettings();break;
    case "dialog.layout":showLayoutSettings();break;
    case "dialog.render":showRenderSettings();break;
    case "render.toggle-ao":
      applyRenderSettings({...renderSettings,ambientOcclusion:!renderSettings.ambientOcclusion});
      break;
    case "dialog.parameters":closeMenu();parameterManager.open();break;
    case "view.now":historyPanel.clearSelection();break;
    case "view.float":workspaceLayout.setTileMode("float");break;
    case "view.dock":workspaceLayout.setTileMode("split");break;
    case "view.float.new":safe(()=>{floatingViews?.add();});break;
    case "view.float.close":floatingViews?.removeAll();break;
    case "view.solid.show":workspaceLayout.setTiledSolidVisible(true);break;
    case "view.solid.hide":workspaceLayout.setTiledSolidVisible(false);break;
    case "prefs.export":exportSettings();break;
    case "prefs.import":input("settings-input").click();break;
    case "prefs.remember":
      prefs=validatePreferences({...prefs,rememberSurfaces:!prefs.rememberSurfaces});
      persistPreferences();
      status("Remember mouse surfaces "+(prefs.rememberSurfaces?"enabled":"disabled"));
      break;
    case "prefs.reset":prefs=defaultPreferences();persistPreferences();status("Settings reset to defaults");break;
  }
}
function dialog(id:string):HTMLDialogElement{return byId<HTMLDialogElement>(id);}
function showShortcuts(binding?:ShortcutAction):void{
  closeMenu();shortcutRecording=null;renderShortcuts();
  const panel=dialog("shortcuts-dialog");
  if(!panel.open)panel.showModal();
  if(binding){
    // Clicking a current Keybinds entry enters the existing validated
    // recording flow. There is no second shortcut store or duplicate logic.
    byId("shortcut-rows").querySelector<HTMLButtonElement>(
      '[data-action="'+binding+'"]')?.click();
  }
}
function renderShortcuts():void {
  const area=byId("shortcut-rows");area.replaceChildren();
  for(const [action,label] of Object.entries(ACTION_LABELS) as [ShortcutAction,string][]){
    const row=document.createElement("div");row.className="shortcut-row";
    const title=document.createElement("span");title.textContent=label;
    const key=document.createElement("button");key.className="button shortcut-key";
    key.textContent=shortcutRecording===action?"Press keys…":displayShortcut(prefs.shortcuts[action])||"Unassigned";
    key.dataset.action=action;
    key.onclick=()=>{
      shortcutRecording=action;byId("shortcut-error").textContent="Press a key combination · Esc to cancel";
      renderShortcuts();
      // The old row button was replaced by renderShortcuts().
      byId("shortcut-rows").querySelector<HTMLButtonElement>(
        '[data-action="'+action+'"]')?.focus();
    };
    const clear=document.createElement("button");clear.className="text-button";clear.textContent="Clear";
    clear.onclick=()=>{
      shortcutRecording=null;
      prefs=validatePreferences({...prefs,shortcuts:{...prefs.shortcuts,[action]:""}});
      persistPreferences();renderShortcuts();
    };
    row.append(title,key,clear);area.append(row);
  }
}
function showTextSettings():void{
  closeMenu();
  const selectFont=select("sketch-font-family");
  selectFont.replaceChildren();
  for(const font of SKETCH_FONT_FAMILIES){
    const option=document.createElement("option");option.value=font;option.textContent=font.split(",")[0];
    selectFont.add(option);
  }
  selectFont.value=prefs.sketchText.fontFamily;
  input("sketch-font-size").value=String(prefs.sketchText.sizePx);
  select("sketch-font-weight").value=String(prefs.sketchText.weight);
  dialog("text-dialog").showModal();
}
function commitTextSettings():void{
  try{
    prefs=validatePreferences({...prefs,sketchText:{
      fontFamily:select("sketch-font-family").value as Preferences["sketchText"]["fontFamily"],
      sizePx:Number(input("sketch-font-size").value),
      weight:Number(select("sketch-font-weight").value) as Preferences["sketchText"]["weight"]
    }});
    persistPreferences();
  }catch(error){status("Sketch font settings invalid: "+String(error),true);}
}
function renderResolutionInfo():void{
  const main=byId("preview");
  const host=main.clientWidth>1&&main.clientHeight>1?main:
    document.querySelector<HTMLElement>(".floating-render-canvas")??main;
  const canvas=host.querySelector<HTMLCanvasElement>("canvas");
  const ratio=Number(host.dataset.pixelRatio)||1;
  const scale=Number(host.dataset.effectiveSupersample)||ratio/Math.max(.5,window.devicePixelRatio||1);
  const requested=renderSettings.supersampling;
  const size=canvas&&host.clientWidth>1
    ?host.clientWidth+"×"+host.clientHeight+" CSS px → "+
      canvas.width+"×"+canvas.height+" backing px"
    :"No visible Solid viewport";
  const samples=host.dataset.msaaEffective??"unavailable";
  const requestedSamples=renderSettings.msaaSamples;
  const hardwareMax=host.dataset.msaaMaxSamples??"?";
  const samplesNote=samples==="browser"
    ?"browser-default canvas MSAA (sample count chosen by browser)"
    :samples+" offscreen samples (requested "+requestedSamples+"; hardware max "+hardwareMax+")";
  const aoCaveat=requestedSamples==="browser"&&renderSettings.ambientOcclusion
    ?" · AO composer bypasses browser canvas MSAA; select explicit 2/4/8 samples":"";
  const clampNote=scale+0.01<requested?" · reduced by framebuffer/texture budget":"";
  byId("render-resolution-info").textContent=
    size+" · SSAA requested "+requested+"×, effective "+scale.toFixed(2)+
    "×"+clampNote+" · MSAA "+samplesNote+aoCaveat+
    " · max "+(renderSettings.renderPixelBudget/1e6)+"M backing pixels/view"+
    " · browser smooth or nearest canvas scaling (custom shader filters not installed)";
}
function syncRenderInspector():void{
  const s=renderSettings;
  input("render-ao").checked=s.ambientOcclusion;
  select("render-supersampling").value=String(s.supersampling);
  select("render-msaa").value=String(s.msaaSamples);
  select("render-pixel-budget").value=String(s.renderPixelBudget);
  select("render-downsample").value=s.downsampleMode;
  input("render-lines-enabled").checked=s.linesEnabled;
  input("render-edge-width").value=String(s.edgeWidthPx);
  input("render-edge-opacity").value=String(s.edgeOpacity);
  input("render-edge-color").value=s.edgeColor;
  input("render-light-ambient").value=String(s.ambientLight);
  input("render-light-key").value=String(s.keyLight);
  input("render-ao-radius").value=String(s.aoRadius);
  input("render-edge-width").disabled=!s.linesEnabled;
  input("render-edge-opacity").disabled=!s.linesEnabled;
  input("render-edge-color").disabled=!s.linesEnabled;
  input("render-ao-radius").disabled=!s.ambientOcclusion;
  byId("render-edge-width-value").textContent=s.edgeWidthPx.toFixed(2)+" px";
  byId("render-edge-opacity-value").textContent=Math.round(s.edgeOpacity*100)+"%";
  byId("render-light-ambient-value").textContent=s.ambientLight.toFixed(2);
  byId("render-light-key-value").textContent=s.keyLight.toFixed(2);
  byId("render-ao-radius-value").textContent=String(s.aoRadius);
  renderResolutionInfo();
}
function applyRenderSettings(next:RenderSettings):void{
  try{
    renderSettings=validateRenderSettings(next);
    saveRenderSettings(renderSettings);
    preview?.setRenderSettings(renderSettings);
    floatingViews?.setRenderSettings(renderSettings);
    syncRenderInspector();
  }catch(error){status("Render settings invalid: "+String(error),true);}
}
function showRenderSettings():void{
  closeMenu();
  syncRenderInspector();
  const panel=dialog("render-dialog");
  // AO experiments are intentionally collapsed, but primary MSAA/SSAA controls
  // must remain outside that disclosure in every layout mode.
  if(!panel.open)panel.show();
  panel.dataset.layoutAtOpen=workspaceLayout.tileMode;
}
function showLayoutSettings():void{
  closeMenu();
  select("tile-mode").value=workspaceLayout.tileMode;
  input("tiled-solid-visible").checked=workspaceLayout.tiledSolidVisible;
  applyFloatOpacity(floatOpacity);
  renderLayoutTileOrder();
  dialog("layout-dialog").showModal();
}
function renderLayoutTileOrder():void{
  const host=byId("tile-order");host.replaceChildren();
  const order=workspaceLayout.tileOrder;
  for(const [index,id] of order.entries()){
    const row=document.createElement("div");
    row.className="tile-order-row";row.draggable=true;row.dataset.tile=id;
    const label=document.createElement("strong");
    label.textContent=(index+1)+". "+({sketch:"Sketch",solid:"Solid",properties:"Properties / inspector"}[id]);
    const move=(delta:number)=>{
      const n=index+delta;
      if(n<0||n>=order.length)return;
      const next=[...order] as typeof order;
      [next[index],next[n]]=[next[n],next[index]];
      workspaceLayout.setTileOrder(next);renderLayoutTileOrder();
    };
    const left=document.createElement("button");left.className="titlebar-action";
    left.textContent="←";left.title="Move left";left.disabled=index===0;left.onclick=()=>move(-1);
    const right=document.createElement("button");right.className="titlebar-action";
    right.textContent="→";right.title="Move right";right.disabled=index===order.length-1;
    right.onclick=()=>move(1);
    row.addEventListener("dragstart",event=>{event.dataTransfer?.setData("text/plain",id);});
    row.addEventListener("dragover",event=>event.preventDefault());
    row.addEventListener("drop",event=>{
      event.preventDefault();
      const moving=event.dataTransfer?.getData("text/plain") as typeof id|undefined;
      if(!moving||!order.includes(moving)||moving===id)return;
      const copy=order.filter(x=>x!==moving);
      copy.splice(copy.indexOf(id),0,moving);
      workspaceLayout.setTileOrder(copy);renderLayoutTileOrder();
    });
    row.append(label,left,right);host.append(row);
  }
}
function showNavigation():void{
  closeMenu();
  const control=select("navigation-preset");
  control.replaceChildren();
  for(const preset of NAVIGATION_PRESETS){
    const option=document.createElement("option");option.value=preset;
    option.textContent=NAVIGATION_LABELS[preset];control.append(option);
  }
  control.value=prefs.navigation;
  input("remember-surfaces").checked=prefs.rememberSurfaces;
  byId("navigation-hint").textContent=NAVIGATION_HINTS[prefs.navigation];
  dialog("navigation-dialog").showModal();
}
function showGrid():void{
  closeMenu();renderGrid();dialog("grid-dialog").showModal();
}
function renderGrid():void{
  const area=byId("grid-rows");area.replaceChildren();
  prefs.grid.tiers.forEach((tier,i)=>{
    const row=document.createElement("div");row.className="grid-tier-row";
    const label=document.createElement("strong");label.textContent=tier.label;
    const enabled=document.createElement("input");enabled.type="checkbox";enabled.checked=tier.enabled;enabled.title="Display "+tier.label;
    const spacing=document.createElement("input");spacing.type="number";spacing.step="any";spacing.min="0.001";
    spacing.value=String(tier.spacing);spacing.setAttribute("aria-label",tier.label+" spacing mm");
    const color=document.createElement("input");color.type="color";color.value=tier.color;
    color.setAttribute("aria-label",tier.label+" grid colour");
    const snap=document.createElement("input");snap.type="checkbox";snap.checked=tier.snap;snap.title="Snap "+tier.label;
    const update=()=>{
      try{
        const layers=prefs.grid.tiers.map((x,k)=>k===i?{...x,enabled:enabled.checked,
          spacing:Number(spacing.value),color:color.value,snap:snap.checked}:x) as Preferences["grid"]["tiers"];
        prefs=validatePreferences({...prefs,grid:{...prefs.grid,tiers:layers}});
        persistPreferences();byId("grid-error").textContent="";
      }catch(error){byId("grid-error").textContent=String(error);}
    };
    for(const el of [enabled,spacing,color,snap])el.addEventListener("change",update);
    const spacingLabel=document.createElement("span");spacingLabel.textContent="Spacing mm";
    const snapLabel=document.createElement("span");snapLabel.textContent="Snap";
    row.append(label,enabled,spacingLabel,spacing,color,snapLabel,snap);
    area.append(row);
  });
  const geometryRow=document.createElement("label");geometryRow.className="check geom-snap";
  const tick=document.createElement("input");tick.type="checkbox";tick.checked=prefs.grid.snapGeometry;
  tick.onchange=()=>{
    prefs=validatePreferences({...prefs,grid:{...prefs.grid,snapGeometry:tick.checked}});
    persistPreferences();
  };
  geometryRow.append(tick,document.createTextNode("Snap to existing geometry (vertices, centres, midpoints)"));
  area.append(geometryRow);
}
function exportSettings():void {
  download(new Blob([JSON.stringify(prefs,null,2)],{type:"application/json"}),"flatcad-settings.json");
  status("Keyboard, grid, polygon and mouse navigation settings exported");
}
async function importSettings(file:File):Promise<void>{
  if(file.size>100000)throw new Error("Settings JSON exceeds 100 KB");
  const replacement=validatePreferences(JSON.parse(await file.text()));
  prefs=replacement;persistPreferences();
  renderToolOptions();
  if(dialog("shortcuts-dialog").open)renderShortcuts();
  if(dialog("grid-dialog").open)renderGrid();
  if(dialog("navigation-dialog").open){
    select("navigation-preset").value=prefs.navigation;
    input("remember-surfaces").checked=prefs.rememberSurfaces;
    byId("navigation-hint").textContent=NAVIGATION_HINTS[prefs.navigation];
  }
  status("Settings imported and applied");
}

// UI events. All menu commands reuse the exact same implementations as direct controls.
input("remember-surfaces").onchange=()=>{
  prefs=validatePreferences({...prefs,rememberSurfaces:input("remember-surfaces").checked});
  persistPreferences();
};
select("navigation-preset").onchange=()=>{
  prefs=validatePreferences({...prefs,navigation:select("navigation-preset").value as NavigationPreset});
  persistPreferences();
  byId("navigation-hint").textContent=NAVIGATION_HINTS[prefs.navigation];
};
document.querySelectorAll<HTMLButtonElement>("[data-menu]").forEach(el=>{
  el.onclick=()=>openMenu(el.dataset.menu!);
});
document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach(el=>{
  el.onclick=()=>setTool(el.dataset.tool as SketchTool);
});
byId("sketch-wrap").addEventListener("pointerdown",event=>{
  if(!(event.target as HTMLElement).closest(".menu-popover"))closeMenu();
});
document.addEventListener("pointerdown",event=>{
  if(!(event.target as HTMLElement).closest("#menus"))closeMenu();
  if(!(event.target as HTMLElement).closest("#face-context-menu"))hideSurfaceContext();
});
button("quick-extrude").onclick=()=>openExtrude();
button("selection-extrude").onclick=()=>openExtrude();
button("selection-delete").onclick=()=>safe(removeSelected);
button("selection-duplicate").onclick=()=>safe(duplicateSelected);
button("selection-properties").onclick=()=>toggleDetails("properties-details");
button("grid-quick").onclick=showGrid;
button("tool-dock-toggle").onclick=()=>{
  if(wasDockDrag){wasDockDrag=false;return;}
  workspaceLayout.setDocked(!workspaceLayout.docked);
};
// The floating toolbar drag grip handles click-to-anchor and drag-to-snap.
button("timeline-now").onclick=()=>historyPanel.clearSelection();
input("tiled-solid-visible").onchange=()=>{
  workspaceLayout.setTiledSolidVisible(input("tiled-solid-visible").checked);
};
input("float-opacity").oninput=()=>{
  try{
    applyFloatOpacity(Number(input("float-opacity").value)/100);
    saveFloatOpacity(floatOpacity);
  }catch(error){status("Floating-window opacity invalid: "+String(error),true);}
};
select("tile-mode").onchange=()=>{
  workspaceLayout.setTileMode(select("tile-mode").value as "split"|"columns"|"float");
};
input("render-ao").onchange=()=>applyRenderSettings({
  ...renderSettings,ambientOcclusion:input("render-ao").checked
});
select("render-supersampling").onchange=()=>applyRenderSettings({
  ...renderSettings,supersampling:
    (Number(select("render-supersampling").value) as RenderSettings["supersampling"])
});
select("render-msaa").onchange=()=>applyRenderSettings({
  ...renderSettings,msaaSamples:select("render-msaa").value==="browser"
    ?"browser":Number(select("render-msaa").value) as RenderSettings["msaaSamples"]
});
select("render-pixel-budget").onchange=()=>applyRenderSettings({
  ...renderSettings,renderPixelBudget:
    Number(select("render-pixel-budget").value) as RenderSettings["renderPixelBudget"]
});
select("render-downsample").onchange=()=>applyRenderSettings({
  ...renderSettings,downsampleMode:
    select("render-downsample").value as RenderSettings["downsampleMode"]
});
input("render-lines-enabled").onchange=()=>applyRenderSettings({
  ...renderSettings,linesEnabled:input("render-lines-enabled").checked
});
for(const [id,field] of [
  ["render-edge-width","edgeWidthPx"],["render-edge-opacity","edgeOpacity"],
  ["render-light-ambient","ambientLight"],["render-light-key","keyLight"],
  ["render-ao-radius","aoRadius"]
] as const){
  input(id).oninput=()=>applyRenderSettings({...renderSettings,[field]:Number(input(id).value)});
}
input("render-edge-color").oninput=()=>applyRenderSettings({
  ...renderSettings,edgeColor:input("render-edge-color").value
});
button("render-clean-preset").onclick=()=>applyRenderSettings({...CLEAN_CAD_RENDER_SETTINGS});
button("render-reset").onclick=()=>applyRenderSettings({...DEFAULT_RENDER_SETTINGS});
button("tile-reset").onclick=()=>{
  workspaceLayout.resetArrangement();select("tile-mode").value=workspaceLayout.tileMode;
  renderLayoutTileOrder();
};
for(const id of ["sketch-font-family","sketch-font-size","sketch-font-weight"]){
  byId(id).addEventListener("change",commitTextSettings);
}
button("sketch-text-reset").onclick=()=>{
  prefs=validatePreferences({...prefs,sketchText:{...DEFAULT_SKETCH_TEXT}});
  persistPreferences();showTextSettingsRefresh();
};
function showTextSettingsRefresh():void{
  select("sketch-font-family").value=prefs.sketchText.fontFamily;
  input("sketch-font-size").value=String(prefs.sketchText.sizePx);
  select("sketch-font-weight").value=String(prefs.sketchText.weight);
}
button("fit-solid").onclick=()=>preview?.fitView();
byId<HTMLDetailsElement>("history-details").addEventListener("toggle",()=>{
  if(byId<HTMLDetailsElement>("history-details").open)
    ensureHistoryThumbnails();
});
button("cancel-extrude").onclick=closeExtrude;
button("dismiss-extrude").onclick=closeExtrude;
button("apply-extrude").onclick=applyExtrude;
select("extrude-mode").addEventListener("change",updateExtrudeMode);
input("extrude-preview").onchange=()=>{
  previewEnabled=input("extrude-preview").checked;
  scheduleOperationPreview();
};
input("extrude-through").onchange=()=>{
  if(input("extrude-through").checked){
    const [min,max]=throughAllBounds();
    input("extrude-z").value=String(min);input("extrude-depth").value=String(max-min);
  }
  canvas.setExtrudeHandle({id:extrudeTarget||"",depth:extrusionNumbers().depth||8});
  scheduleOperationPreview();
};
input("extrude-depth").oninput=()=>{
  if(!extrudeTarget)return;
  let depth=NaN;
  try{depth=numericExpression(input("extrude-depth").value,doc.parameters??[]);}
  catch{/* Editing a partial formula must not throw during pointer feedback. */}
  input("extrude-through").checked=false;
  // Never silently rewrite an explicit/face-picked start plane.
  if(Number.isFinite(depth)&&depth!==0)
    canvas.setExtrudeHandle({id:extrudeTarget,depth});
  positionExtrudeMenu();
  scheduleOperationPreview();
};
input("extrude-z").oninput=()=>{
  input("extrude-through").checked=false;
  scheduleOperationPreview();
};
input("extrude-z").addEventListener("focus",()=>{facePickField="z";});
input("extrude-depth").addEventListener("focus",()=>{facePickField="depth";});
button("undo").onclick=()=>undoRedo(historyIndex-1);
button("redo").onclick=()=>undoRedo(historyIndex+1);
input("document-name").onchange=()=>safe(()=>change(validateDocument({...doc,name:input("document-name").value.trim()})));
input("project-input").onchange=async event=>{
  const el=event.target as HTMLInputElement;
  if(el.files?.[0]){
    try{await openProject(el.files[0]);}
    catch(error){status("Project import rejected: "+String(error),true);}
  }
  el.value="";
};
input("dxf-input").onchange=async event=>{
  const el=event.target as HTMLInputElement,file=el.files?.[0],snapshot=doc;
  el.value="";
  if(!file)return;
  try{
    if(file.size>2_000_000)throw new Error("DXF exceeds 2 MB");
    const loaded=importSketchDXF(await file.text(),file.name.slice(0,120));
    if(doc!==snapshot)throw new Error("Document changed while importing");
    closeExtrude();selectedIds=[];selectedId=null;lastSurfaceZ=null;
    change(loaded);setTool("select");
  }catch(error){status(String(error),true);}
};
input("settings-input").onchange=async event=>{
  const el=event.target as HTMLInputElement;
  if(el.files?.[0]){
    try{await importSettings(el.files[0]);}
    catch(error){status("Settings import rejected: "+String(error),true);}
  }
  el.value="";
};
function stopShortcutRecording():void{
  shortcutRecording=null;
  byId("shortcut-error").textContent="";
}
document.querySelectorAll<HTMLButtonElement>("[data-close]").forEach(el=>{
  el.onclick=()=>{
    const target=el.dataset.close!;
    // HTMLDialogElement.close() dispatches its 'close' event asynchronously.
    // Clear recording *before* closing so the immediately following CAD
    // key cannot be captured by a cancelled Keybinds reassignment.
    if(target==="shortcuts-dialog")stopShortcutRecording();
    dialog(target).close();
  };
});
dialog("shortcuts-dialog").addEventListener("cancel",stopShortcutRecording);
dialog("shortcuts-dialog").addEventListener("close",stopShortcutRecording);
button("shortcut-reset").onclick=()=>{
  prefs=validatePreferences({...prefs,shortcuts:{...defaultPreferences().shortcuts}});
  persistPreferences();shortcutRecording=null;renderShortcuts();
};
button("grid-reset").onclick=()=>{
  prefs=validatePreferences({...prefs,grid:defaultPreferences().grid});
  persistPreferences();renderGrid();
};
button("settings-export").onclick=exportSettings;
button("settings-import").onclick=()=>input("settings-input").click();

const MODAL_SHORTCUT_BLOCKERS=[
  "shortcuts-dialog","grid-dialog","navigation-dialog",
  "text-dialog","layout-dialog","parameters-dialog","precision-dialog"
] as const;
/** Preserve the browser's native editing/keyboard controls without allowing
 * nonmodal inspector focus to disable every CAD shortcut. Browser show()
 * normally focuses a button inside the dialog, and range inputs keep focus
 * after pointer drags. Neither should own unmodified R/C/E/G tool chords.
 */
function nativeInputOwnsKey(event:KeyboardEvent):boolean{
  const target=event.target;
  if(!(target instanceof Element))return false;
  if(target.closest('textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]'))
    return true;
  const input=target.closest("input");
  if(input){
    const type=(input.getAttribute("type")||"text").toLowerCase();
    if(!["range","checkbox","radio","color"].includes(type))return true;
    // Sliders, toggles and colour pickers retain their native keyboard
    // navigation, activation and adjustment keys.
    return ["Space","Enter","Home","End","PageUp","PageDown"].includes(event.code)||
      event.code.startsWith("Arrow");
  }
  // Space/Enter activate focusable controls, even in the nonmodal inspector.
  if((event.code==="Space"||event.code==="Enter")&&
    target.closest("button,summary,[role='button']"))return true;
  return false;
}
function canvasShortcutsBlocked(event:KeyboardEvent):boolean{
  return MODAL_SHORTCUT_BLOCKERS.some(id=>dialog(id).open)||
    nativeInputOwnsKey(event);
}
document.addEventListener("keydown",event=>{
  if(shortcutRecording){
    event.preventDefault();event.stopPropagation();
    if(event.code==="Escape"){shortcutRecording=null;renderShortcuts();return;}
    const action=shortcutRecording;
    try{
      const chord=validateShortcut(chordFromEvent(event));
      prefs=validatePreferences({...prefs,shortcuts:{...prefs.shortcuts,[action]:chord}});
      shortcutRecording=null;persistPreferences();byId("shortcut-error").textContent="";renderShortcuts();
    }catch(error){byId("shortcut-error").textContent=String(error);}
    return;
  }
  if(MODAL_SHORTCUT_BLOCKERS.some(id=>dialog(id).open))return;
  const inRenderInspector=event.target instanceof Element &&
    Boolean(event.target.closest("#render-dialog"));
  // Contextual CAD Enter/Escape must take priority when an extrusion numeric
  // field has focus. These existing tool controls deliberately use Enter to
  // commit. Do not apply those contextual actions to keys in Render controls.
  if(!inRenderInspector&&!byId("extrude-flyout").hidden){
    if(event.code==="Escape"){event.preventDefault();closeExtrude();setTool("select");return;}
    if(event.code==="Enter"){event.preventDefault();applyExtrude();return;}
  }
  if(!inRenderInspector&&activeTool==="line"){
    if(event.code==="Escape"){event.preventDefault();canvas.cancelLine();return;}
    if(event.code==="Enter"){event.preventDefault();canvas.finishLine(false);return;}
    if(event.code==="Backspace"){event.preventDefault();canvas.removeLastLinePoint();return;}
  }
  if(nativeInputOwnsKey(event))return;
  // Non-text inspector controls can retain focus after using the Render
  // panel; nativeInputOwnsKey has already protected their adjustment keys.
  let chord=chordFromEvent(event);
  // Ctrl/Command shortcuts map to one user-facing preference unless rebound.
  if(event.metaKey&&!event.ctrlKey)chord=chord.replace("Meta+","Control+");
  const selectedShortcut=Object.entries(prefs.shortcuts).find(([,value])=>value===chord)?.[0];
  if(selectedShortcut){event.preventDefault();command(selectedShortcut);return;}
  if(chord==="Control+KeyY"){event.preventDefault();undoRedo(historyIndex+1);return;}
  // Fit uses the normal user-configurable shortcut map, like other tools.
  if(chord==="Escape"){
    if(!byId("face-context-menu").hidden)hideSurfaceContext();
    else if(activeMenu)closeMenu();else setTool("select");return;
  }
});
document.addEventListener("keydown",event=>{
  if(event.code==="Space"&&!event.repeat&&!canvasShortcutsBlocked(event)){
    if(activeTool!=="pan"){event.preventDefault();priorTool=activeTool;setTool("pan");}
  }
});
let priorTool:SketchTool|null=null;
document.addEventListener("keyup",event=>{
  if(event.code==="Space"&&priorTool){setTool(priorTool);priorTool=null;}
});
window.addEventListener("storage",event=>{
  if(event.key===FLOAT_OPACITY_KEY)applyFloatOpacity(loadFloatOpacity());
  if(event.key===RENDER_SETTINGS_KEY){
    renderSettings=loadRenderSettings();
    preview?.setRenderSettings(renderSettings);
    floatingViews?.setRenderSettings(renderSettings);
    if(dialog("render-dialog").open)syncRenderInspector();
  }
  if(event.key===PREFS_KEY){
    prefs=loadPreferences();canvas.setPreferences(prefs);
    preview?.setNavigationPreset(prefs.navigation);
    floatingViews?.setNavigationPreset(prefs.navigation);
    byId("extrude-nav-hint").textContent=NAVIGATION_HINTS[prefs.navigation];
    input("remember-surfaces").checked=prefs.rememberSurfaces;
    root!.style.setProperty("--sketch-text-size",prefs.sketchText.sizePx+"px");
  }
});
byId("extrude-nav-hint").textContent=NAVIGATION_HINTS[prefs.navigation];
function isLandscapeHistory():boolean{
  return window.matchMedia("(orientation: landscape) and (min-width:780px)").matches;
}
function placeHistoryTimeline():void{
  const target=byId(isLandscapeHistory()?"timeline-content":"history-inline-host");
  const list=byId("feature-list");
  if(list.parentElement!==target){
    target.append(list);
    renderHistory(); // DOM position determines chronological vs newest-first UI.
  }
  if(isLandscapeHistory()&&byId("preview").dataset.buildState==="ready")
    ensureHistoryThumbnails();
}
window.addEventListener("resize",()=>{
  positionExtrudeMenu();placeHistoryTimeline();
  requestAnimationFrame(positionDockCluster);
  requestAnimationFrame(positionFloatingPanel);
});
root.style.setProperty("--sketch-text-size",prefs.sketchText.sizePx+"px");
installNumericWheel(document);
placeHistoryTimeline();
setTool(activeTool);render();rebuild();
