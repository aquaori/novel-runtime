import {test} from "node:test";
import assert from "node:assert/strict";
import {_electron} from "playwright";
import {createRequire} from "node:module";
const executablePath=createRequire(import.meta.url)("electron");
import {mkdtemp,rm,readdir,readFile,mkdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
const traces=new WeakMap();
async function trackedPage(app,options){const page=await app.firstWindow(options);const out=process.env.NOVEL_RUNTIME_E2E_ARTIFACTS;if(out&&!traces.has(app)){await mkdir(out,{recursive:true});await page.context().tracing.start({screenshots:true,snapshots:true,sources:false});traces.set(app,{page,out,id:randomUUID()});}return page;}
async function closeTracked(app){const item=traces.get(app);if(item){traces.delete(app);try{await item.page.screenshot({path:join(item.out,item.id+".png"),timeout:3000});}catch{}try{await item.page.context().tracing.stop({path:join(item.out,item.id+".zip")});}catch(e){console.error("trace capture:",String(e));}}await app.close();}
test("desktop demo: generate, approve, restart and reopen canon", {timeout:120000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),"novel-e2e-"));
 let app;
 try{
  const launch=()=>_electron.launch({executablePath,args:[".","--demo"],env:{...process.env,NOVEL_RUNTIME_TEST_DIR:dir},timeout:30000});
  app=await launch();app.on("console",m=>console.log("electron:",m.text()));let page=await trackedPage(app,{timeout:45000});page.on("pageerror",e=>console.error("renderer:",e.message));
  await page.getByText("Demo · 无网络",{exact:true}).waitFor();
  await page.getByPlaceholder("本章目标及明确约束").fill("写回家的场景");
  await page.getByRole("button",{name:"规划并创作"}).click();
  await page.getByRole("button",{name:"确认并提交"}).waitFor();
  await page.locator(".editor").waitFor();
  await page.waitForFunction(()=>document.querySelector(".editor")?.value?.includes("她推开门"));
  page.once("dialog",d=>d.accept());
  await page.getByRole("button",{name:"确认并提交"}).click();
  await page.getByRole("button",{name:"第1章",exact:true}).waitFor();
  await closeTracked(app);app=await launch();page=await trackedPage(app);
  await page.getByRole("button",{name:"第1章",exact:true}).click();
  await page.getByText("她推开门，屋里的灯还亮着。",{exact:true}).waitFor();
  assert.ok(true);
 }finally{if(app)await closeTracked(app).catch(()=>{});await rm(dir,{recursive:true,force:true});}
});

test("desktop isolates books and restores autosaved working copies", {timeout:120000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),"novel-project-e2e-"));let app;
 try{
 const launch=()=>_electron.launch({executablePath,args:[".","--demo"],env:{...process.env,NOVEL_RUNTIME_TEST_DIR:dir},timeout:30000});
 app=await launch();let page=await trackedPage(app);
 await page.getByText("Demo · 无网络",{exact:true}).waitFor();
 await page.locator(".editor").fill("原始小说的未提交稿件。");
 await page.getByText("已自动保存",{exact:true}).waitFor();
 await page.getByPlaceholder("新小说书名").fill("另一本小说");
 await page.getByRole("button",{name:"创建小说",exact:true}).click();
 await page.waitForFunction(()=>document.querySelector(".editor")?.value==="");
 await page.locator(".editor").fill("另一本小说的稿件。");
 await page.getByText("已自动保存",{exact:true}).waitFor();
 await page.getByLabel("当前小说",{exact:true}).selectOption("legacy");
 await page.waitForFunction(()=>document.querySelector(".editor")?.value==="原始小说的未提交稿件。");
 await closeTracked(app);app=await launch();page=await trackedPage(app);
 await page.waitForFunction(()=>document.querySelector(".editor")?.value==="原始小说的未提交稿件。");
 await page.getByLabel("当前小说",{exact:true}).selectOption({label:"另一本小说"});
 await page.waitForFunction(()=>document.querySelector(".editor")?.value==="另一本小说的稿件。");
 }finally{if(app)await closeTracked(app).catch(()=>{});await rm(dir,{recursive:true,force:true});}
});

test("0.5 workbench: rich draft, visual events, Copilot, outline and grounded historical editing",{timeout:180000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),"novel-studio-e2e-"));let app;
 try{
 const launch=()=>_electron.launch({executablePath,args:[".","--demo"],env:{...process.env,NOVEL_RUNTIME_TEST_DIR:dir},timeout:30000});
 app=await launch();let page=await trackedPage(app);page.on("dialog",d=>d.accept());page.on("pageerror",e=>console.error("renderer:",e.message));page.setDefaultTimeout(20000);
 await page.getByText("Demo · 无网络",{exact:true}).waitFor();
 await page.locator(".editor").fill("她推开门。");
 await page.getByRole("button",{name:"富文本编辑",exact:true}).click();
 const rich=page.getByRole("dialog",{name:"富文本编辑"});
 await rich.locator(".richProse").fill("她推开门。灯还亮着。");
 await rich.getByRole("button",{name:"检查 Markdown 差异"}).click();
 await rich.getByRole("button",{name:"应用到工作副本"}).click();
 await page.waitForFunction(()=>document.querySelector(".editor")?.value?.includes("灯还亮着"));
 await page.getByRole("button",{name:"手动稿件验收"}).click();
 await page.getByRole("button",{name:"编辑状态变更"}).click();
 await page.getByRole("button",{name:"新增状态提议"}).click();
 const event=page.locator(".eventForm");
 await event.getByLabel("实体",{exact:true}).fill("她");
 await event.getByLabel("字段",{exact:true}).fill("位置");
 await event.getByLabel("新状态",{exact:true}).fill("家");
 await event.getByLabel("原文证据",{exact:true}).fill("推开门");
 await event.getByRole("button",{name:"校验并保存"}).click();
 await page.getByRole("button",{name:"确认并提交"}).click();
 await page.getByRole("button",{name:"第1章",exact:true}).waitFor();
 await page.getByText("知识库录入",{exact:true}).click();
 await page.getByPlaceholder("粘贴设定、人物、伏笔等").fill("这座房子有一盏灯。");
 await page.getByRole("button",{name:"保存知识",exact:true}).click();
 await page.getByRole("button",{name:"世界观 · canonical",exact:true}).waitFor();
 await page.getByRole("button",{name:"创作工作台",exact:true}).click();
 const studio=page.getByRole("dialog",{name:"创作工作台"});
 await studio.getByLabel("作者协作消息").fill("讨论小说");
 await studio.getByRole("button",{name:"发送给 Copilot"}).click();
 await studio.getByText("这是离线演示。正式模式可读取当前工程并提议修改。",{exact:true}).waitFor();
 await studio.getByLabel("世界观 · canonical").check();
 await studio.getByRole("button",{name:"整理选中资料"}).click();
 await studio.getByText("演示提案",{exact:true}).waitFor();
 await studio.getByRole("button",{name:"批准",exact:true}).click();
 await studio.getByText("暂无提案。",{exact:true}).waitFor();
 await studio.getByRole("button",{name:"大纲规划",exact:true}).click();
 await studio.getByRole("button",{name:"创建全书规划"}).click();
 await studio.getByLabel("标题",{exact:true}).fill("全书主线");
 await studio.getByLabel("剧情目标",{exact:true}).fill("调查灯的秘密");
 await studio.getByRole("button",{name:"确认大纲"}).click();
 await studio.getByRole("button",{name:/全书主线/}).waitFor();
 await studio.getByRole("button",{name:"叙事图谱",exact:true}).click();
 await studio.getByRole("button",{name:"新增时间点"}).click();
 await studio.getByLabel("名称",{exact:true}).fill("开门");
 await studio.getByLabel("逐字原文证据",{exact:true}).fill("推开门");
 await studio.getByRole("button",{name:"验证并保存叙事图谱"}).click();
 await studio.getByRole("button",{name:/开门/}).waitFor();
 await studio.getByRole("button",{name:"历史修订",exact:true}).click();
 await studio.getByRole("button",{name:"打开章节"}).click();
 await studio.locator(".historyEditor").fill("她推开门。灯还亮着。屋里很安静。");
 await studio.getByRole("button",{name:"保留既有状态校验"}).click();
 await studio.getByRole("button",{name:"提交历史修订"}).click();
 await studio.getByRole("button",{name:"打开章节"}).click();
 await studio.locator(".historyEditor").waitFor();
 await page.waitForFunction(()=>document.querySelector(".historyEditor")?.value?.includes("屋里很安静"));
 await studio.getByRole("button",{name:/使用 .* 稿件（重新校验）/}).waitFor();
 await studio.getByRole("button",{name:"返回正文"}).click();
 await page.getByRole("button",{name:"第1章",exact:true}).click();
 await page.waitForFunction(()=>document.querySelector(".prose")?.textContent==="她推开门。灯还亮着。屋里很安静。");
 }finally{if(app)await closeTracked(app).catch(()=>{});await rm(dir,{recursive:true,force:true});}
});

test("1.0 closure: optional graph/audit stages and atomic two-chapter revision", {timeout:180000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),"novel-closure-e2e-"));let app;
 try{
 app=await _electron.launch({executablePath,args:[".","--demo"],env:{...process.env,NOVEL_RUNTIME_TEST_DIR:dir},timeout:30000});const page=await trackedPage(app);page.on("dialog",d=>d.accept());page.setDefaultTimeout(20000);
 await page.getByText("Demo · 无网络",{exact:true}).waitFor();
 await page.getByLabel("双向证据核验（+1）").check();await page.getByLabel("自动提取叙事图谱（+1）").check();
 for(let i=1;i<=2;i++){
 await page.getByPlaceholder("本章目标及明确约束").fill("写第"+i+"章");
 await page.getByRole("button",{name:"规划并创作"}).click();
 await page.getByRole("button",{name:"确认并提交"}).click();
 await page.getByRole("button",{name:"第"+i+"章",exact:true}).waitFor();
 }
 await page.getByRole("button",{name:"创作工作台",exact:true}).click();const studio=page.getByRole("dialog",{name:"创作工作台"});
 await studio.getByRole("button",{name:"跨章修订",exact:true}).click();
 for(let i=1;i<=2;i++){
 await studio.locator('input[type="number"]').fill(String(i));await studio.getByRole("button",{name:"打开章节",exact:true}).click();
 await studio.getByLabel("批次正文").fill("修订第"+i+"章。");
 await studio.getByRole("button",{name:"保留旧状态加入批次"}).click();await studio.getByText("第"+i+"章状态提议",{exact:true}).waitFor();
 }
 await studio.getByRole("button",{name:"验证完整批次"}).click();await studio.getByRole("button",{name:"提交原子修订"}).click();
 await studio.getByRole("button",{name:"查看修订批次历史"}).click();await studio.getByRole("button",{name:"回滚最新批次"}).waitFor();
 await studio.getByRole("button",{name:"返回正文"}).click();await page.getByRole("button",{name:"第1章",exact:true}).click();await page.getByText("修订第1章。",{exact:true}).waitFor();
 }finally{if(app)await closeTracked(app).catch(()=>{});await rm(dir,{recursive:true,force:true});}
});

test("Lab Runner desktop: offline and mock live suites write reports without modifying active novel",{timeout:180000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),"novel-lab-e2e-"));const output=join(dir,"reports");await mkdir(output);let app;
 try{
 app=await _electron.launch({executablePath,args:[".","--demo"],env:{...process.env,NOVEL_RUNTIME_TEST_DIR:dir},timeout:30000});const page=await trackedPage(app);page.setDefaultTimeout(30000);
 await page.getByText("Demo · 无网络",{exact:true}).waitFor();
 await page.locator(".editor").fill("真实工作副本的测试标记，不应进入报告。");
 await page.getByText("已自动保存",{exact:true}).waitFor();
 const before=await page.evaluate(()=>window.novel.status());
 await app.evaluate(({dialog},path)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path]});dialog.showMessageBox=async()=>({response:1,checkboxChecked:false});},output);
 await page.getByRole("button",{name:"Lab Runner · 本地验收"}).click();const lab=page.getByRole("dialog",{name:"Lab Runner"});
 await lab.getByRole("button",{name:"运行验收"}).click();await lab.getByText("报告已保存",{exact:true}).waitFor();
 await lab.getByRole("button",{name:"标准 · 最多 20 次"}).click();await lab.getByRole("button",{name:"运行验收"}).click();await lab.getByText("报告已保存",{exact:true}).waitFor();
 const dirs=await readdir(output);assert.equal(dirs.length,2);
 const reports=await Promise.all(dirs.map(d=>readFile(join(output,d,"private","report.json"),"utf8")));
 assert.ok(reports.every(x=>!x.includes("真实工作副本的测试标记")));
 const parsed=reports.map(x=>JSON.parse(x));assert.ok(parsed.some(x=>x.mode==="offline"&&x.calls===0&&x.cases.every(c=>c.status==="pass")));
 const mock=parsed.find(x=>x.mode==="mock");assert.ok(mock);assert.equal(mock.calls,13);assert.deepEqual(mock.cases.filter(c=>c.status!=="pass").map(c=>[c.id,c.detail]),[]);
 // Create a historical report with a single failure, then verify UI-level selective rerun.
 const oldPath=join(dir,"previous-report.json");
 const old={...mock,cases:mock.cases.map(c=>c.id==="live-harness"?{...c,status:"fail",detail:"previous failure"}:c)};
 const {writeFile}=await import("node:fs/promises");await writeFile(oldPath,JSON.stringify(old));
 await app.evaluate(({dialog},path)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path]});},oldPath);
 await lab.getByRole("button",{name:"导入历史报告"}).click();
 await lab.getByRole("heading",{name:/历史报告/}).waitFor();
 assert.equal(await lab.getByRole("checkbox",{name:"live-harness",exact:true}).isChecked(),true);
 assert.equal(await lab.getByRole("checkbox",{name:"live-targeted-edit",exact:true}).isChecked(),false);
 await app.evaluate(({dialog},path)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path]});},output);
 await lab.getByRole("button",{name:"运行验收"}).click();await lab.getByText("报告已保存",{exact:true}).waitFor();
 const reruns=await Promise.all((await readdir(output)).map(async d=>JSON.parse(await readFile(join(output,d,"private","report.json"),"utf8"))));
 const rerun=reruns.find(r=>r.config.sourceRunId===mock.id);assert.ok(rerun);assert.equal(rerun.calls,6);assert.deepEqual(rerun.cases.map(c=>[c.id,c.status]),[["live-harness","pass"]]);
 await lab.getByRole("button",{name:"关闭",exact:true}).click();
 const after=await page.evaluate(()=>window.novel.status());
 assert.equal(after.revision,before.revision);assert.equal(after.working.body,before.working.body);assert.equal(after.working.title,before.working.title);assert.deepEqual(after.usage,before.usage);assert.deepEqual(after.chapters,before.chapters);
 }finally{if(app)await closeTracked(app).catch(()=>{});await rm(dir,{recursive:true,force:true});}
});
