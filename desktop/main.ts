import {app,BrowserWindow,ipcMain,shell,safeStorage,dialog} from "electron";
import {join,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync,rmSync} from "node:fs";
import {NovelStore,type Candidate} from "../src/store.js";
import {ResponsesProvider,type ModelProvider} from "../src/provider.js";
import {makeChapterPipeline,prepareCandidate} from "../src/chapter-pipeline.js";
import {signIn,refresh,listModels,makeHostId,type Session} from "../src/siwc.js";
import {compileContext} from "../src/context.js";
import type {Scene} from "../src/skills.js";
import {auditCandidate} from "../src/audit.js";
const dir=dirname(fileURLToPath(import.meta.url));
let store:NovelStore,win:BrowserWindow,session:Session|undefined,hostId:string, busy=false;
let credentials:string;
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
 const hp=join(root,"host-id");if(existsSync(hp))hostId=readFileSync(hp,"utf8");else{hostId=makeHostId();writeFileSync(hp,hostId,{mode:0o600});}
 credentials=join(root,"credentials.enc");
 if(existsSync(credentials)&&safeStorage.isEncryptionAvailable()){try{session=JSON.parse(safeStorage.decryptString(readFileSync(credentials)));}catch{session=undefined;}}
 win=new BrowserWindow({width:1280,height:860,webPreferences:{preload:join(dir,"preload.cjs"),contextIsolation:true,nodeIntegration:false,sandbox:true}});
 win.webContents.setWindowOpenHandler(()=>({action:"deny"}));
 win.webContents.on("will-navigate",event=>event.preventDefault());
 handler("novel:status",()=>({chapters:store.chapters(),revision:store.revision(),account:session?.email??(session?"Connected":null),draft:store.loadDraft("current")??null}));
 handler("novel:login",async()=>{if(!safeStorage.isEncryptionAvailable()||safeStorage.getSelectedStorageBackend?.()==="basic_text")throw new Error("Secure OS credential storage unavailable");persist(await signIn(hostId,u=>shell.openExternal(u),session));return {email:session?.email??"Connected"};});
 handler("novel:forget",()=>{session=undefined;rmSync(credentials,{force:true});return true;});
 handler("novel:models",async()=>listModels(await access()));
 handler("novel:document",a=>{store.putDocument(requireString(a.id,200),requireString(a.title,500),requireString(a.body),a.required===true);return true;});
 handler("novel:generate",async a=>{
  const model=validateModel(a.model),goal=requireString(a.goal,10000),query=requireString(a.query,2000);
  if(!goal.trim()||!sceneTypes.includes(a.scene))throw new Error("Invalid chapter task");
  const chapter={number:store.chapters().length+1,title:requireString(a.title,500),body:""};
  const graph=makeChapterPipeline(provider(model),store.events());
  const result=await graph.invoke({records:store.context(query),budget:32000,scene:a.scene,goal,chapter,revision:store.revision()});
  store.saveDraft("current",result.candidate);
  return {candidate:result.candidate,review:result.review,included:result.included,findings:result.findings};
 });
 handler("novel:prepare",async a=>{
  const old=store.loadDraft("current");if(!old)throw new Error("No draft");
  const chapter={...old.chapter,body:requireString(a.body),title:requireString(a.title,500)};
  const c=await prepareCandidate(provider(validateModel(a.model)),chapter,old.expectedRevision,compileContext(store.context(requireString(a.query,2000)),32000).text);
  store.saveDraft("current",c);return {candidate:c,findings:auditCandidate(c,store.events())};
 });
 handler("novel:commit",a=>{
  const c=store.loadDraft("current");if(!c||a.approved!==true||requireString(a.body)!==c.chapter.body||requireString(a.title,500)!==c.chapter.title)throw new Error("Confirm the exact audited draft");
  if(auditCandidate(c,store.events()).some(f=>f.severity==="error"))throw new Error("Draft has blocking findings");
  store.commit("current",true);return store.chapters();
 });
 handler("novel:export",async()=>{const r=await dialog.showSaveDialog(win,{defaultPath:"novel.md",filters:[{name:"Markdown",extensions:["md"]}]});if(r.canceled||!r.filePath)return false;writeFileSync(r.filePath,store.chapters().map(c=>"# "+c.title+"\n\n"+c.body).join("\n\n"),"utf8");return true;});
 win.loadFile(join(dir,"index.html"));
});
app.on("window-all-closed",()=>{store?.close();app.quit();});
