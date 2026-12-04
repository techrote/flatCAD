import {test,expect,type Page} from "@playwright/test";
import {readFile} from "node:fs/promises";
import {engineeringSpecimens} from "../src/specimens";
async function menu(page:Page,group:string,command:string){
  await page.locator('[data-menu="'+group+'"]').click();
  await page.locator('[data-command="'+command+'"]').click();
}
async function project(page:Page){
  return page.evaluate(()=>JSON.parse(localStorage.getItem("flatcad.project.v1")||"null"));
}
test("precision fabrication specimens: actual kernel volumes, reopen and STEP framing",async({page})=>{
  test.setTimeout(300000);
  await page.goto("/");
  await expect(page.locator("#preview")).toHaveAttribute("data-build-state","ready");
  for(const s of engineeringSpecimens()){
    await menu(page,"file","precision.specimen");
    await page.getByLabel("Specimen",{exact:true}).selectOption(s.id);
    await page.locator("#precision-apply").click();
    await expect(page.locator("#precision-dialog")).toBeHidden();
    await expect(page.locator("#preview")).toHaveAttribute("data-build-state","ready");
    const volume=Number(await page.locator("#status").getAttribute("data-volume-mm3"));
    await expect(page.locator("#status")).toHaveAttribute("data-solid-count","1");
    expect(Math.abs(volume-s.volume)).toBeLessThan(Math.max(1e-6,s.volume*1e-7));
    expect((await project(page)).name).toBe(s.name);
    const box=JSON.parse((await page.locator("#status").getAttribute("data-bounds-mm"))!);
    for(let i=0;i<2;i++)for(let j=0;j<3;j++)expect(Math.abs(box[i][j]-s.bounds[i][j])).toBeLessThan(1e-5);
    const pending=page.waitForEvent("download");
    await menu(page,"file","file.step");
    const download=await pending;
    expect((await readFile((await download.path())!,"utf8")).slice(0,300)).toContain("ISO-10303-21");
    await download.saveAs(test.info().outputPath("step-"+s.id+".step"));
    if(s.id==="panel"||s.id==="fixture"){
      const dxfPending=page.waitForEvent("download");await menu(page,"file","file.dxf");
      await (await dxfPending).saveAs(test.info().outputPath("sketch-"+s.id+".dxf"));
    }
  }
  const saved=await project(page);
  await page.reload();
  await expect(page.locator("#preview")).toHaveAttribute("data-build-state","ready");
  expect(await project(page)).toEqual(saved);
});
test("precision fabrication pattern, region, undo and SVG download",async({page})=>{
  await page.goto("/");
  await expect(page.locator("#preview")).toHaveAttribute("data-build-state","ready");
  const doc={schemaVersion:2,name:"Region test",units:"mm",profiles:[
    {id:"outer",kind:"rectangle",x:-50,y:-30,width:100,height:60},
    {id:"hole",kind:"circle",x:-15,y:0,radius:3}
  ],features:[]};
  await page.locator("#project-input").setInputFiles({name:"region.flatcad.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(doc))});
  await expect(page.locator("#profile-count")).toHaveText("2 profiles");
  await menu(page,"view","view.profiles");
  await page.locator("#profile-list button").filter({hasText:"hole"}).click();
  await menu(page,"sketch","precision.grid");
  await page.getByLabel("Columns",{exact:true}).fill("2");await page.getByLabel("Rows",{exact:true}).fill("1");
  await page.getByLabel("X pitch (mm)",{exact:true}).fill("30");
  await page.locator("#precision-apply").click();
  await expect(page.locator("#profile-count")).toHaveText("3 profiles");
  await page.locator("#profile-list button").filter({hasText:"outer"}).click();
  await page.locator("#profile-list button").filter({hasText:"hole"}).click({modifiers:["Control"]});
  await page.locator("#profile-list button").filter({hasText:"precision_"}).click({modifiers:["Control"]});
  await menu(page,"model","precision.region");
  await expect(page.locator("#sketch")).toHaveAttribute("data-region-preview","3");
  await page.getByLabel("Depth (mm)",{exact:true}).fill("-8");
  await page.locator("#precision-apply").click();
  await expect(page.locator("#precision-dialog")).toBeHidden();
  await expect(page.locator("#preview")).toHaveAttribute("data-build-state","ready");
  expect(Math.abs(Number(await page.locator("#status").getAttribute("data-volume-mm3"))-(6000-18*Math.PI)*8)).toBeLessThan(.001);
  await page.locator("#undo").click();await expect(page.locator("#feature-count")).toHaveText("0 operations");
  await page.locator("#redo").click();await expect(page.locator("#feature-count")).toHaveText("3 operations");
  const pending=page.waitForEvent("download");await menu(page,"file","file.svg");
  const svg=await readFile((await (await pending).path())!,"utf8");expect(svg).toContain('width="102mm"');
});

test("precision fabrication nested island and disconnected region kernel witness",async({page})=>{
  await page.goto("/");
  const doc={schemaVersion:2,name:"Island",units:"mm",profiles:[
    {id:"outer",kind:"circle",x:0,y:0,radius:20},{id:"hole",kind:"circle",x:0,y:0,radius:10},
    {id:"island",kind:"circle",x:0,y:0,radius:3},{id:"other",kind:"rectangle",x:30,y:-5,width:10,height:10}
  ],features:[]};
  await page.locator("#project-input").setInputFiles({name:"island.flatcad.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(doc))});
  await expect(page.locator("#profile-count")).toHaveText("4 profiles");
  await menu(page,"view","view.profiles");
  const rows=page.locator("#profile-list button");
  await rows.nth(0).click();for(let i=1;i<4;i++)await rows.nth(i).click({modifiers:["Control"]});
  await menu(page,"model","precision.region");
  await page.getByLabel("Depth (mm)",{exact:true}).fill("-2");
  await page.locator("#precision-apply").click();
  await expect(page.locator("#precision-dialog")).toBeHidden();
  await expect(page.locator("#preview")).toHaveAttribute("data-build-state","ready");
  expect(Math.abs(Number(await page.locator("#status").getAttribute("data-volume-mm3"))-2*(309*Math.PI+100))).toBeLessThan(.001);
  await expect(page.locator("#status")).toHaveAttribute("data-solid-count","3");
  const pending=page.waitForEvent("download");await menu(page,"file","file.step");
  await (await pending).saveAs(test.info().outputPath("step-region-forest.step"));
});

test("precision fabrication DXF import/export, invalid refusal and keyboard authoring",async({page})=>{
  await page.goto("/");
  await expect(page.locator("#preview")).toHaveAttribute("data-build-state","ready");
  const dxf="0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n4\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nCIRCLE\n10\n0\n20\n0\n40\n10\n0\nENDSEC\n0\nEOF\n";
  const upload=async(data:string)=>page.locator("#dxf-input").setInputFiles({name:"circle.dxf",mimeType:"application/dxf",buffer:Buffer.from(data)});
  await upload(dxf);await expect(page.locator("#profile-count")).toHaveText("1 profiles");
  await expect(page.locator("#preview")).toHaveAttribute("data-build-state","ready");
  const loaded=await project(page);expect(loaded.profiles[0]).toMatchObject({kind:"circle",radius:10,x:0,y:0});
  await upload(dxf.replace("70\n4","70\n1"));
  await expect(page.locator("#status")).toContainText("explicit $INSUNITS=4");
  expect(await project(page)).toEqual(loaded);
  await menu(page,"view","view.profiles");
  await page.locator("#profile-list button").click();
  await page.keyboard.press("e");
  await expect(page.locator("#extrude-flyout")).toBeVisible();
  await page.locator("#extrude-z").fill("0");await page.locator("#extrude-depth").fill("8");
  await page.locator("#apply-extrude").click();
  await expect(page.locator("#extrude-flyout")).toBeHidden();
  await expect(page.locator("#preview")).toHaveAttribute("data-build-state","ready");
  expect(Math.abs(Number(await page.locator("#status").getAttribute("data-volume-mm3"))-800*Math.PI)).toBeLessThan(.001);
  const pending=page.waitForEvent("download");await menu(page,"file","file.dxf");
  const download=await pending;await download.saveAs(test.info().outputPath("sketch-circle.dxf"));
  expect((await readFile((await download.path())!,"utf8"))).toContain("\nCIRCLE\n");
});

test("precision fabrication worker restart and timed source replay",async({page})=>{
  await page.goto("/");
  await expect(page.locator("#preview")).toHaveAttribute("data-build-state","ready");
  const before=Number(await page.locator("#status").getAttribute("data-volume-mm3"));
  await menu(page,"model","model.kernel.restart");
  await expect(page.locator("#preview")).toHaveAttribute("data-build-state","ready");
  expect(Number(await page.locator("#status").getAttribute("data-volume-mm3"))).toBeCloseTo(before,6);
  const timing=JSON.parse((await page.locator("#status").getAttribute("data-kernel-timing"))!);
  for(const key of ["validationMs","initializeMs","replayMs","meshMs","workerTotalMs","roundTripMs"])
    expect(Number.isFinite(timing[key])&&timing[key]>=0).toBe(true);
  await test.info().attach("kernel-timing",{body:JSON.stringify(timing,null,2),contentType:"application/json"});
});

test("precision fabrication analytic tangent arc, line alignment and native arc reopen",async({page})=>{
  await page.goto("/");
  const doc={schemaVersion:2,name:"Draft lines",units:"mm",profiles:[
    {id:"reference",kind:"path",closed:false,points:[{x:10,y:-5},{x:10,y:5}]},
    {id:"target",kind:"path",closed:false,points:[{x:0,y:0},{x:5,y:0}]}
  ],features:[]};
  await page.locator("#project-input").setInputFiles({name:"lines.flatcad.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(doc))});
  await expect(page.locator("#profile-count")).toHaveText("2 profiles");
  await menu(page,"view","view.profiles");
  const rows=page.locator("#profile-list button");
  await rows.nth(0).click();await rows.nth(1).click({modifiers:["Control"]});
  await menu(page,"sketch","precision.line-edit");
  await page.getByLabel("Line operation").selectOption("trim-extend");
  await page.locator("#precision-apply").click();
  await expect(page.locator("#precision-dialog")).toBeHidden();
  expect((await project(page)).profiles[1].points[1]).toEqual({x:10,y:0});
  // Select only the target line by clearing the reference using Ctrl.
  await rows.nth(0).click({modifiers:["Control"]});
  await menu(page,"sketch","precision.tangent");
  await page.getByLabel("Radius (mm)").fill("3");await page.getByLabel("Signed turn (°)").fill("90");
  await page.locator("#precision-apply").click();
  await expect(page.locator("#profile-count")).toHaveText("3 profiles");
  const saved=await project(page);
  expect(saved.profiles[2]).toMatchObject({kind:"arc",x:10,y:3,radius:3,start:270,sweep:90});
  await page.keyboard.press("e");await expect(page.locator("#status")).toContainText("Only closed");
  expect((await project(page)).features).toHaveLength(0);
  await page.reload();await expect(page.locator("#profile-count")).toHaveText("3 profiles");expect(await project(page)).toEqual(saved);
});

test("precision fabrication invalid zero-volume cut never commits",async({page})=>{
  await page.goto("/");
  await expect(page.locator("#preview")).toHaveAttribute("data-build-state","ready");
  const initial=Number(await page.locator("#status").getAttribute("data-volume-mm3"));
  await menu(page,"view","view.profiles");
  await page.locator("#profile-list button").filter({hasText:"plate"}).click();
  await menu(page,"model","model.cut");
  await expect(page.locator("#extrude-flyout")).toBeVisible();
  await page.locator("#extrude-preview").uncheck();
  const before=await project(page);
  await page.locator("#apply-extrude").click();
  await expect(page.locator("#status")).toContainText("Operation refused");
  await expect(page.locator("#extrude-flyout")).toBeVisible();
  expect(await project(page)).toEqual(before);
  expect(Number(await page.locator("#status").getAttribute("data-volume-mm3"))).toBeCloseTo(initial,6);
  await page.locator("#cancel-extrude").click();
});

test("precision fabrication selection cycling uses overlapping canvas geometry",async({page})=>{
  await page.goto("/");
  const doc={schemaVersion:2,name:"Overlap",units:"mm",profiles:[
    {id:"outer",kind:"rectangle",x:-30,y:-30,width:60,height:60},
    {id:"inner",kind:"circle",x:0,y:0,radius:10}
  ],features:[]};
  await page.locator("#project-input").setInputFiles({name:"overlap.flatcad.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(doc))});
  await expect(page.locator("#profile-count")).toHaveText("2 profiles");
  const bounds=(await page.locator("#sketch").boundingBox())!;
  await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
  await page.mouse.click(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
  await expect(page.locator("#selection-name")).toHaveText("circle");
  await menu(page,"sketch","edit.cycle");
  await expect(page.locator("#selection-name")).toHaveText("rectangle");
  expect(await project(page)).toEqual(doc);
});
