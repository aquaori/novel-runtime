import {app,BrowserWindow,ipcMain,shell,safeStorage,dialog} from "electron";
import {join,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync,rmSync} from "node:fs";
import {NovelStore,type Candidate} from "../src/store.js";
import {ResponsesProvider,type ModelProvider} from "../src/provider.js";
import {prepareCandidate} from "../src/chapter-pipeline.js";
import {startTask,runTask,type TaskInput} from "../src/production.js";
import {importNovelSkill} from "../src/skill-import.js";
import {baseline,type SkillModule} from "../src/skills.js";
import {signIn,refresh,listModels,makeHostId,type Session} from "../src/siwc.js";
import {compileContext} from "../src/context.js";
import type {Scene} from "../src/skills.js";
import {auditCandidate} from "../src/audit.js";
const dir=dirname(fileURLToPath(import.meta.url));
let store:NovelStore,win:BrowserWindow,session:Session|undefined,hostId:string, busy=false;
let credentials:string;
let modules:SkillModule[]=baseline;
function persist(s:Session){
 if(!safeStorage.isEncryptionAvailable()||safeStorage.getSelectedStorageBackend?.()==="basic_text")throw new Error("Secure OS credential storage unavailable");
 const tmp=credentials+".tmp";writeFileSync(tmp,safeStorage.encryptString(JSON.stringify(s)),{mode:0o600});renameSync(tmp,credentials);
 session=s;
}
async function access(){if(!session)throw new Error("Connect ChatGPT first");if(session.expiresAt<Date.now()+60000)persist(await refresh(session));return session.accessToken;}
const sceneTypes:Scene[]=["daily","combat","mystery","relationship","transition"];
function requireString(x:unknown,max=1000000){if(typeof x!=="string"||x.length>max)throw new Error("Invalid input");return x;}
function handler(name:string,fn:(arg:any)=>unknown){
 ipcMain.handle(name,async(e,arg)=>{if(e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame)throw new Error("Unauthorized IPC");
 if(busy)throw new Error("Another task is active");busy=true;try{return await fn(arg);}finally{busy=false;}});
}
function provider(model:string):ModelProvider{return new ResponsesProvider(access,model);}
function validateModel(model:unknown){return requireString(model,200);}
app.whenReady().then(()=>{
 const root=app.getPath("userData");mkdirSync(root,{recursive:true,mode:0o700});
 store=new NovelStore(join(root,"novel.sqlite"));
 const savedSkill=store.getSetting("skill-modules");if(savedSkill){try{modules=JSON.parse(savedSkill);}catch{modules=baseline;}}
 const hp=join(root,"host-id");if(existsSync(hp))hostId=readFileSync(hp,"utf8");else{hostId=makeHostId();writeFileSync(hp,hostId,{mode:0o600});}
 credentials=join(root,"credentials.enc");
 if(existsSync(credentials)&&safeStorage.isEncryptionAvailable()){try{session=JSON.parse(safeStorage.decryptString(readFileSync(credentials)));}catch{session=undefined;}}
 win=new BrowserWindow({width:1280,height:860,webPreferences:{preload:join(dir,"preload.cjs"),contextIsolation:true,nodeIntegration:false,sandbox:true}});
 win.webContents.setWindowOpenHandler(()=>({action:"deny"}));
 win.webContents.on("will-navigate",event=>event.preventDefault());
 handler("novel:status",()=>{
 const jobId=store.getSetting("current-job"),job=jobId?store.job(jobId):undefined;
 return {chapters:store.chapters(),documents:store.documents(),revision:store.revision(),account:session?.email??(session?"Connected":null),draft:store.loadDraft("current")??null,job:job?{id:job.id,status:job.status,stages:Object.keys(job.stages),model:(job.input as TaskInput).model,review:(job.stages.review as {review?:string}|undefined)?.review,included:(job.stages.context as {included?:string[]}|undefined)?.included}:null,skill:modules.map(m=>m.id)};
 });
 handler("novel:login",async()=>{if(!safeStorage.isEncryptionAvailable()||safeStorage.getSelectedStorageBackend?.()==="basic_text")throw new Error("Secure OS credential storage unavailable");persist(await signIn(hostId,u=>shell.openExternal(u),session));return {email:session?.email??"Connected"};});
 handler("novel:forget",()=>{session=undefined;rmSync(credentials,{force:true});return true;});
 handler("novel:models",async()=>listModels(await access()));
 handler("novel:document",a=>{store.putDocument(requireString(a.id,200),requireString(a.title,500),requireString(a.body),a.required===true);return true;});
 handler("novel:skill",async a=>{
  const selected=await dialog.showOpenDialog(win,{properties:["openDirectory"]});
  if(selected.canceled||!selected.filePaths[0])return false;
  const imported=importNovelSkill(selected.filePaths[0],a?.strict===true);
  store.setSetting("skill-modules",JSON.stringify(imported));modules=imported;return true;
 });
 handler("novel:deleteDocument",a=>{store.deleteDocument(requireString(a,200));return true;});
 handler("novel:generate",async a=>{
  const model=validateModel(a.model),goal=requireString(a.goal,10000),query=requireString(a.query,2000);
  if(!goal.trim()||!sceneTypes.includes(a.scene))throw new Error("Invalid chapter task");
  if(store.loadDraft("current"))throw new Error("Confirm or discard the existing draft before starting a new task");
  const id=startTask(store,{model,goal,query,scene:a.scene,title:requireString(a.title,500)},modules);
  return runTask(store,id,provider(model));
 });
 handler("novel:resume",async()=>{
  const id=store.getSetting("current-job"),job=id?store.job(id):undefined;
  if(!id||!job||!["running","failed","pending"].includes(job.status))throw new Error("No resumable task");
  return runTask(store,id,provider(validateModel((job.input as TaskInput).model)));
 });
 handler("novel:discard",()=>{const id=store.getSetting("current-job");if(id)store.setJobStatus(id,"discarded");store.discardDraft("current");return true;});
 handler("novel:prepare",async a=>{
  const old=store.loadDraft("current");if(!old)throw new Error("No draft");
  const chapter={...old.chapter,body:requireString(a.body),title:requireString(a.title,500)};
  const c=await prepareCandidate(provider(validateModel(a.model)),chapter,old.expectedRevision,compileContext(store.context(requireString(a.query,2000)),32000).text);
  store.saveDraft("current",c);return {candidate:c,findings:auditCandidate(c,store.events())};
 });
 handler("novel:commit",a=>{
  const c=store.loadDraft("current");if(!c||a.approved!==true||requireString(a.body)!==c.chapter.body||requireString(a.title,500)!==c.chapter.title)throw new Error("Confirm the exact audited draft");
  if(auditCandidate(c,store.events()).some(f=>f.severity==="error"))throw new Error("Draft has blocking findings");
  store.commit("current",true);const id=store.getSetting("current-job");if(id)store.setJobStatus(id,"committed");return store.chapters();
 });
 handler("novel:export",async()=>{const r=await dialog.showSaveDialog(win,{defaultPath:"novel.md",filters:[{name:"Markdown",extensions:["md"]}]});if(r.canceled||!r.filePath)return false;writeFileSync(r.filePath,store.chapters().map(c=>"# "+c.title+"\n\n"+c.body).join("\n\n"),"utf8");return true;});
 win.loadFile(join(dir,"index.html"));
});
app.on("window-all-closed",()=>{store?.close();app.quit();});
