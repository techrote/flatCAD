import {test,expect} from "@playwright/test";
import {writeFile} from "node:fs/promises";
test("precision scaling exact 10 / 100 / 500 feature replay",async({page})=>{
  test.skip(process.env.FLATCAD_PRECISION_PERF!=="1","Dedicated bounded performance campaign only");
  test.setTimeout(850000);
  const rows:unknown[]=[];
  let failures=0;
  try{
    await page.goto("/");
    for(const count of [10,100,500,10]){
      const side=Math.ceil(Math.sqrt(count-1)),width=side*6+6;
      const profiles:unknown[]=[{id:"base",kind:"rectangle",x:0,y:0,width,height:width}];
      const features:unknown[]=[{id:"base_add",profileId:"base",operation:"add",z:0,depth:4}];
      for(let i=0;i<count-1;i++){
        profiles.push({id:"h"+i,kind:"circle",x:6+6*(i%side),y:6+6*Math.floor(i/side),radius:1.5});
        features.push({id:"cut"+i,profileId:"h"+i,operation:"cut",z:0,depth:4});
      }
      const doc={schemaVersion:2,name:"Scaling "+count,units:"mm",profiles,features};
      const start=Date.now(),expected=(width*width-(count-1)*Math.PI*2.25)*4;
      try{
        await page.locator("#project-input").setInputFiles({name:"scale.flatcad.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(doc))});
        await expect(page.locator("#feature-count")).toHaveText(count+" operations");
        await expect(page.locator("#preview")).toHaveAttribute("data-build-state","ready",{timeout:190000});
        const observed=Number(await page.locator("#status").getAttribute("data-volume-mm3"));
        const timing=JSON.parse((await page.locator("#status").getAttribute("data-kernel-timing"))!);
        const sketchDrawMs=Number(await page.locator("#sketch").getAttribute("data-draw-ms"));
        const passed=Number.isFinite(observed)&&Math.abs(observed-expected)<=expected*1e-7;
        rows.push({count,expected,observed,wallMs:Date.now()-start,timing,sketchDrawMs,status:passed?"PASS":"FAIL"});
        if(!passed)failures++;
      }catch(error){failures++;rows.push({count,status:"FAIL",wallMs:Date.now()-start,error:String(error)});}
      // Prevent on-demand history thumbnails from polluting the next measured build.
      await page.reload();
      await expect(page.locator("#profile-count")).toHaveText(count+" profiles");
      // Restart from an empty model before the next scale point.
      await page.locator('[data-menu="file"]').click();await page.locator('[data-command="file.new"]').click();
      await expect(page.locator("#preview")).toHaveAttribute("data-build-state","ready");
    }
  }finally{
    await writeFile(test.info().outputPath("precision-scaling.json"),JSON.stringify({source:process.env.FLATCAD_SOURCE_SHA,rows},null,2));
  }
  expect(failures).toBe(0);
});
