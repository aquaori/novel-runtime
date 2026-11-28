import {test} from "node:test";
import assert from "node:assert/strict";
import {_electron} from "playwright";
import {createRequire} from "node:module";
const executablePath=createRequire(import.meta.url)("electron");
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
test("desktop demo: generate, approve, restart and reopen canon", {timeout:120000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),"novel-e2e-"));
 let app;
 try{
  const launch=()=>_electron.launch({executablePath,args:[".","--demo"],env:{...process.env,NOVEL_RUNTIME_TEST_DIR:dir},timeout:30000});
  app=await launch();app.on("console",m=>console.log("electron:",m.text()));let page=await app.firstWindow({timeout:45000});page.on("pageerror",e=>console.error("renderer:",e.message));
  await page.getByText("Demo · 无网络",{exact:true}).waitFor();
  await page.getByPlaceholder("本章目标及明确约束").fill("写回家的场景");
  await page.getByRole("button",{name:"规划并创作"}).click();
  await page.getByRole("button",{name:"确认并提交"}).waitFor();
  await page.locator(".editor").waitFor();
  await page.waitForFunction(()=>document.querySelector(".editor")?.value?.includes("她推开门"));
  page.once("dialog",d=>d.accept());
  await page.getByRole("button",{name:"确认并提交"}).click();
  await page.getByRole("button",{name:"第1章",exact:true}).waitFor();
  await app.close();app=await launch();page=await app.firstWindow();
  await page.getByRole("button",{name:"第1章",exact:true}).click();
  await page.getByText("她推开门，屋里的灯还亮着。",{exact:true}).waitFor();
  assert.ok(true);
 }finally{if(app)await app.close().catch(()=>{});await rm(dir,{recursive:true,force:true});}
});
