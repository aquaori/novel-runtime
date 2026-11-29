import {app,BrowserWindow,ipcMain,shell,safeStorage,dialog,type IpcMainInvokeEvent} from "electron";
import type {Confirmation} from "./ui.js";
import {join,dirname,basename} from "node:path";
import {parseBookArchive} from "../src/book-archive.js";
import {validBranchName} from "../src/branch-name.js";
import {fileURLToPath} from "node:url";
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync,rmSync,readdirSync,statSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {defaultConfig,parseProjectConfig} from "../src/project-config.js";
import type {NarrativeEvent} from "../src/narrative.js";
import {NovelStore,type Candidate} from "../src/store.js";
import {ResponsesProvider,BudgetProvider,type ModelProvider} from "../src/provider.js";
import {resolveTaskLength} from "../src/task-length.js";
import {prepareCandidate} from "../src/chapter-pipeline.js";
import {startTask,runTask,assembleChapterRecords,type TaskInput} from "../src/production.js";
import {importNovelSkill,importDeepReference} from "../src/skill-import.js";
import {baseline,sceneTypes,type SkillModule} from "../src/skills.js";
import {signIn,refresh,listModels,makeHostId,revoke,type Session} from "../src/siwc.js";
import {activate,clearActive,type AccountVault} from "../src/accounts.js";
import {compileContext} from "../src/context.js";
import type {Scene} from "../src/skills.js";
import {exportProject,restoreProject} from "../src/project-backup.js";
import {auditCandidate} from "../src/audit.js";
import {ProjectLibrary,parseImportedChapter} from "../src/library.js";
import {applyEdits,parseReview,structuredReviewPrompt} from "../src/review.js";
import {OllamaEmbedding,fuseContext} from "../src/semantic.js";
import {parseKnowledgeMeta} from "../src/knowledge.js";
import {runCopilot,initializeProject} from "../src/copilot.js";
import {targetedRevision} from "../src/targeted-revision.js";
import {semanticAudit} from "../src/semantic-audit.js";
import {proposeGraph,prepareDraftGraph} from "../src/graph-extraction.js";
import {parsePlan,planImpact} from "../src/planner.js";
import {auditStoryGraph,narrativeAnalytics} from "../src/story-graph.js";
import {chooseProfile,contextPolicy} from "../src/adaptive.js";
import {benchmarkTasks,runBenchmark,maxBenchCalls,type BenchMode} from "../src/benchmark.js";
import {parseLabConfig,runLab,labMaxCalls,type LabReport} from "../src/lab.js";
import {writeLabReport,importPreviousLab} from "../src/lab-report.js";
import {selectedLabCases} from "../src/lab-catalog.js";
import {UpdateManager} from "./update-manager.js";
import {snapshotProjects,parseWorkspace,atomicText} from "../src/update-backup.js";
const dir=dirname(fileURLToPath(import.meta.url));
let store:NovelStore,win:BrowserWindow,session:Session|undefined,hostId:string, busy=false;
let credentials:string;
let updates:UpdateManager|undefined, installing=false;
let vault:AccountVault={profiles:[]};
let modules:SkillModule[]=baseline;
let root:string, projectRoot:string, library:ProjectLibrary, project="legacy", branch="main", controller:AbortController|undefined;
const demo=process.argv.includes("--demo");
let catalog=new Set<string>();
let stage="";
function persistVault(v:AccountVault){
 if(!safeStorage.isEncryptionAvailable()||safeStorage.getSelectedStorageBackend?.()==="basic_text")throw new Error("Secure OS credential storage unavailable");
 const tmp=credentials+".tmp";writeFileSync(tmp,safeStorage.encryptString(JSON.stringify(v)),{mode:0o600});renameSync(tmp,credentials);
 vault=v;session=v.profiles.find(p=>p.registration.clientId===v.activeId)?.session;
}
function persist(s:Session){persistVault(activate(vault,s));}
async function access(){if(!session)throw new Error("Connect ChatGPT first");if(session.expiresAt<Date.now()+60000)persist(await refresh(session));return session.accessToken;}

function requireString(x:unknown,max=1000000){if(typeof x!=="string"||x.length>max)throw new Error("Invalid input");return x;}
function requireMainFrame(event:IpcMainInvokeEvent){
 if(event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame)throw new Error("Unauthorized IPC");
}
function handler(name:string,fn:(arg:any)=>unknown){
 ipcMain.handle(name,async(e,arg)=>{requireMainFrame(e);
 if(busy||installing)throw new Error("Another task is active");busy=true;controller=new AbortController();try{return await fn(arg);}finally{busy=false;controller=undefined;stage="";}});
}
function snapshotHandler(name:string,read:()=>object){
 ipcMain.handle(name,event=>{
  requireMainFrame(event);
  if(installing)throw new Error("Installation active");
  // These synchronous reads leave the active task and its cancellation controller alone.
  return read();
 });
}
function provider(model:string):ModelProvider{
 if(demo){return {async generate(req){if(req.instructions.includes("分类整理知识库"))return JSON.stringify({description:"演示提案",change:{kind:"knowledge",documents:[{id:"demo-proposed",title:"演示资料",body:"示例整理结果",required:false,status:"proposed",category:"notes",effectiveChapter:0}]}});if(req.instructions.includes("作者协作助手"))return JSON.stringify({type:"answer",reply:"这是离线演示。正式模式可读取当前工程并提议修改。"});if(req.instructions.includes("叙事图谱增量"))return "{}";if(req.instructions.includes("仅完成作者要求的局部修改")){const x=JSON.parse(req.context);return JSON.stringify([{quote:x.selection,replacement:x.selection+"（演示修改）"}]);}if(req.instructions.includes("语义一致性核验"))return "[]";if(req.instructions.includes("历史摘要"))return "示例历史摘要，需作者核对。";if(req.instructions.includes("提取本章"))return "[]";if(req.instructions.includes("审稿"))return "示例审稿：已完成。";if(req.instructions.includes("拟定"))return "她回到家，发现一盏灯。";return "她推开门，屋里的灯还亮着。";}};}
 if(!catalog.has(model))throw new Error("Choose a model from the current account catalog");
 return new ResponsesProvider(access,model,fetch,controller?.signal,text=>{if(stage==="write"&&!win.isDestroyed())win.webContents.send("novel:delta",text);},(u,tag)=>store.recordUsage(["benchmark","historical-extract","copilot","initialize","summary","historical-revision","graph-extract","quick-edit","semantic-audit"].includes(stage)?undefined:store.getSetting("current-job"),tag??stage,model,u));
}
function validateModel(model:unknown){return requireString(model,200);}
async function semantic(query:string){const cfg=projectConfig();if(!cfg.embeddingModel)return [];return store.semanticContext(query,cfg.recentChapters,new OllamaEmbedding(cfg.embeddingModel),controller?.signal);}
function projectConfig(){const s=store.getSetting("project-config");return s?parseProjectConfig(JSON.parse(s)):defaultConfig;}
function branchPath(name:string){if(!validBranchName(name)||name.toLowerCase()==="main"&&name!=="main")throw new Error("Invalid branch name");return name==="main"?join(projectRoot,"novel.sqlite"):join(projectRoot,"branches",name+".sqlite");}
function branchList(){return ["main",...readdirSync(join(projectRoot,"branches")).filter(n=>n.endsWith(".sqlite")).map(n=>n.slice(0,-7))];}
function branchInfo(){return branchList().map(name=>{let db:DatabaseSync|undefined;try{db=new DatabaseSync(branchPath(name),{readOnly:true});const get=(key:string)=>db!.prepare("SELECT value FROM settings WHERE key=?").get(key)?.value;const n=get("forked-at");const parent=get("forked-from");const through=typeof n==="string"&&/^\d+$/.test(n)?Number(n):null;return {name,parent:typeof parent==="string"&&validBranchName(parent)?parent:null,through,chapters:Number(db.prepare("SELECT COUNT(*) AS n FROM chapters").get()?.n??0)};}catch{return {name,parent:null,through:null,chapters:null};}finally{db?.close();}});}
function openBranch(name:string){const next=new NovelStore(branchPath(name));store?.close();store=next;branch=name;const saved=store.getSetting("skill-modules");modules=saved?JSON.parse(saved):baseline;}
function openProject(id:string){const target=library.path(id);mkdirSync(join(target,"branches"),{recursive:true,mode:0o700});const previous=projectRoot;projectRoot=target;try{openBranch("main");project=id;}catch(e){projectRoot=previous;throw e;}}
function projects(){return library.ids().map(id=>{const file=join(library.path(id),"title.txt");return {id,title:id==="legacy"?"原始项目":existsSync(file)?readFileSync(file,"utf8"):id};});}
function progress(s:string){stage=s;if(!win.isDestroyed())win.webContents.send("novel:stage",s);}
function accountId(){return demo?"demo":session?.clientId;}
if(demo){const demoRoot=process.env.NOVEL_RUNTIME_TEST_DIR??join(app.getPath("appData"),"Novel Runtime Demo");app.setPath("userData",demoRoot);}
const instance=app.requestSingleInstanceLock();
if(!instance)app.quit();
if(instance)app.whenReady().then(async()=>{
 root=app.getPath("userData");mkdirSync(root,{recursive:true,mode:0o700});library=new ProjectLibrary(root);
 const currentVersion=app.getVersion(),versionFile=join(root,"last-app-version");
 let previousVersion="unknown";try{previousVersion=readFileSync(versionFile,"utf8").trim();}catch{}
 let workspace={project:"legacy",branch:"main"};
 try{workspace=parseWorkspace(JSON.parse(readFileSync(join(root,"workspace.json"),"utf8")));}catch{}
 if(!demo&&previousVersion!==currentVersion)await snapshotProjects(root,previousVersion,currentVersion,workspace);
 try{openProject(workspace.project);if(workspace.branch!=="main"&&branchList().includes(workspace.branch))openBranch(workspace.branch);}catch{openProject("legacy");}
 if(!demo)atomicText(versionFile,currentVersion);
 const hp=join(root,"host-id");if(existsSync(hp))hostId=readFileSync(hp,"utf8");else{hostId=makeHostId();writeFileSync(hp,hostId,{mode:0o600});}
 credentials=join(root,"credentials.enc");
 if(!demo&&existsSync(credentials)&&safeStorage.isEncryptionAvailable()){try{
 const raw=JSON.parse(safeStorage.decryptString(readFileSync(credentials)));
 vault=Array.isArray(raw.profiles)?raw:activate({profiles:[]},raw as Session);
 session=vault.profiles.find(p=>p.registration.clientId===vault.activeId)?.session;
 }catch{session=undefined;vault={profiles:[]};}}
 let uiTheme:"light"|"dark"="light";
 let modalOpen=false;
 const titleBarTheme=()=>uiTheme==="dark"
  ?(modalOpen?{color:"#090a0d",symbolColor:"#596273",height:46}:{color:"#111318",symbolColor:"#a5aebc",height:46})
  :(modalOpen?{color:"#8b909a",symbolColor:"#2e3440",height:46}:{color:"#f4f5f7",symbolColor:"#4b5565",height:46});
 const windowsChrome = process.platform === "win32" ? {
  titleBarStyle: "hidden" as const,
  titleBarOverlay: titleBarTheme(),
 } : {};
 win=new BrowserWindow({
  width:1280,height:860,backgroundColor:"#f4f5f7",...windowsChrome,
  webPreferences:{preload:join(dir,"preload.cjs"),contextIsolation:true,nodeIntegration:false,sandbox:true}
 });
 if(process.platform==="win32")win.removeMenu();
 let pendingConfirmation:{id:string;resolve:(approved:boolean)=>void}|undefined;
 function confirmInWindow(prompt:Confirmation){
  return new Promise<boolean>(resolve=>{
   if(pendingConfirmation||win.webContents.isDestroyed()){resolve(false);return;}
   const id=randomUUID();
   pendingConfirmation={id,resolve};
   win.webContents.send("novel:confirmRequest",id,prompt);
  });
 }
 ipcMain.on("novel:confirmResult",(event,id:unknown,approved:unknown)=>{
  if(event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||
    !pendingConfirmation||pendingConfirmation.id!==id||typeof approved!=="boolean")return;
  const {resolve}=pendingConfirmation;
  pendingConfirmation=undefined;
  resolve(approved);
 });
 win.webContents.once("destroyed",()=>{pendingConfirmation?.resolve(false);pendingConfirmation=undefined;});
 ipcMain.on("novel:modalVisible",(event,visible:unknown)=>{
  if(process.platform!=="win32"||event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||
    typeof visible!=="boolean"||win.isDestroyed())return;
  modalOpen=visible;
  win.setTitleBarOverlay(titleBarTheme());
  win.setMinimizable(!visible);
  win.setMaximizable(!visible);
  win.setClosable(!visible);
 });
 ipcMain.on("novel:theme",(event,theme:unknown)=>{
  if(process.platform!=="win32"||event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||
    (theme!=="light"&&theme!=="dark")||win.isDestroyed())return;
  uiTheme=theme;
  win.setTitleBarOverlay(titleBarTheme());
 });
 win.webContents.session.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
 win.webContents.session.setPermissionCheckHandler(()=>false);
 win.webContents.setWindowOpenHandler(()=>({action:"deny"}));
 win.webContents.on("will-navigate",event=>event.preventDefault());
 updates=new UpdateManager(root,join(dir,"update-trust.json"),demo,status=>{if(!win.isDestroyed())win.webContents.send("novel:updateStatus",status);},()=>{installing=false;});
 for(const [name,action] of Object.entries({updateStatus:()=>updates!.get(),updateCheck:()=>updates!.check(),updateDownload:()=>updates!.download(),updateChannel:(arg:unknown)=>updates!.channel(arg)})){
  ipcMain.handle("novel:"+name,(e,arg)=>{if(e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame)throw Error("Unauthorized IPC");if(installing&&name!=="updateStatus")throw Error("Installation active");return action(arg);});
 }
 handler("novel:updateInstall",async a=>{
  if(a?.approved!==true||a.project!==project||a.branch!==branch||a.revision!==store.revision())throw Error("Save the current workspace and retry");
  installing=true;
  try{
   const result=await updates!.install(async()=>{
    const state={project,branch};
    const path=await snapshotProjects(root,app.getVersion(),updates!.get().target??"unknown",state);
    atomicText(join(root,"workspace.json"),JSON.stringify(state));
    return path;
   });
   if(result.phase!=="installing")installing=false;
   return result;
  }catch(e){installing=false;throw e;}
 });
 function assistantStatus(){
  return {
   revision:store.revision(),messages:store.copilotMessages(),
   copilotTrace:JSON.parse(store.getSetting("copilot-trace")??"[]"),
   writingTask:JSON.parse(store.getSetting("copilot-writing-task")??"null"),
   proposals:store.pendingProposals(),documents:store.documentList(),chapters:store.chapterList(),entities:store.entities()
  };
 }
 snapshotHandler("novel:assistantStatus",assistantStatus);
 snapshotHandler("novel:studioStatus",()=>{
 const graph=store.storyGraph();return {...assistantStatus(),plan:store.plan(),planVersions:store.planVersions(),graph,graphIssues:auditStoryGraph(graph,n=>store.chapter(n)?.body,store.chapterCount()),analytics:narrativeAnalytics(graph,store.chapterList()),summaries:store.summaryStatus(),latestEvents:store.latestEvents(),historyReview:store.pendingHistoryReview(),chapters:store.chapterList(),entities:store.entities(),constraints:store.constraints(),volumes:store.volumes()};
 });
 handler("novel:planImpact",a=>{if(a.revision!==store.revision())throw Error("Stale outline");return planImpact(store.plan(),parsePlan(a.nodes),store.chapterCount());});
 handler("novel:planSave",a=>store.setPlan(a.nodes,a.revision,a.approved===true));
 handler("novel:copilot",async a=>{progress("copilot");return runCopilot(store,new BudgetProvider(provider(validateModel(a.model)),projectConfig().requestBudget??48000),requireString(a.message,12000),a.maxCalls??5);});
 handler("novel:initialize",async a=>{progress("initialize");return initializeProject(store,new BudgetProvider(provider(validateModel(a.model)),projectConfig().requestBudget??48000),a.ids);});
 handler("novel:proposal",a=>{const id=requireString(a.id,100);if(a.approved===true)store.applyProposal(id,true);else if(a.reject===true)store.setProposalStatus(id,"rejected");else throw Error("Confirm proposal decision");return true;});
 handler("novel:graphExtract",async a=>{progress("graph-extract");return proposeGraph(store,new BudgetProvider(provider(validateModel(a.model)),projectConfig().requestBudget??48000),a.start,a.end);});
 handler("novel:storyGraph",a=>store.setStoryGraph(a.graph,a.revision,a.approved===true));
 handler("novel:summaryGenerate",async a=>{const chapters=store.chapterRange(a.start,a.end),revision=store.revision();progress("summary");const text=await new BudgetProvider(provider(validateModel(a.model)),projectConfig().requestBudget??48000).generate({instructions:"生成历史摘要。只基于给定原文，保留人物状态、因果、未回收伏笔与出处章节。不得编造。",context:JSON.stringify(chapters)});return {text,revision};});
 handler("novel:summarySave",a=>store.saveSummary({id:requireString(a.id,100),start:a.start,end:a.end,text:requireString(a.text,12000)},a.revision,a.approved===true));
 handler("novel:summaryDelete",a=>{store.deleteSummary(requireString(a.id,100),a.revision,a.approved===true);return true;});
 handler("novel:canonVersions",a=>{if(!Number.isSafeInteger(a)||a<1)throw Error("Invalid chapter");return store.canonVersions(a);});
 handler("novel:historyRevision",async a=>{const old=store.chapter(a.number);if(!old||a.revision!==store.revision())throw Error("Stale historical chapter");const chapter={...old,title:requireString(a.title,500),body:requireString(a.body)};const cfg=projectConfig();let candidate:Candidate;
 if(a.extract===true){progress("historical-revision");candidate=await prepareCandidate(new BudgetProvider(provider(validateModel(a.model)),cfg.requestBudget??48000),chapter,store.revision(),compileContext(store.historicalContext(old.number),cfg.contextBudget,cfg.tokenBudget).text,store.events(),store.constraints());}else{const prior=store.events().filter(e=>e.chapter===old.number);if(prior.some(e=>!chapter.body.includes(e.source.quote)))throw Error("Original event evidence changed; re-extract state");candidate={chapter,events:prior.map(e=>({...e,status:"draft"})),expectedRevision:store.revision()};}
 const impact=store.historicalImpact(candidate);return {candidate,impact};});
 handler("novel:batchPrepare",async a=>{const old=store.chapter(a.number);if(!old||a.revision!==store.revision())throw Error("Stale chapter");const chapter={...old,title:requireString(a.title,500),body:requireString(a.body)};if(a.extract===true){progress("historical-revision");return prepareCandidate(new BudgetProvider(provider(validateModel(a.model)),projectConfig().requestBudget??48000),chapter,store.revision(),compileContext(store.historicalContext(old.number),projectConfig().contextBudget,projectConfig().tokenBudget).text,store.events(),store.constraints());}return {chapter,expectedRevision:store.revision(),events:store.events().filter(e=>e.chapter===old.number).map(e=>({...e,status:"draft"}))};});
 handler("novel:batchImpact",a=>{const r=store.batchImpact(a.candidates,a.revision,a.graph);return {chapters:r.chapters,affected:r.affected,review:r.review,issues:r.issues};});
 handler("novel:batchCommit",a=>store.reviseBatch(a.candidates,a.revision,a.approved===true,a.graph));
 handler("novel:historyImpact",a=>store.historicalImpact(a));
 handler("novel:historyCommit",a=>{if(!a.candidate||!Array.isArray(a.candidate.events)||a.candidate.events.length>100)throw Error("Invalid candidate");return store.reviseCanon(a.candidate,a.approved===true);});
 handler("novel:historyAcknowledge",a=>{store.acknowledgeHistory(a.number,a.revision,a.approved===true);return true;});
 handler("novel:taskTrace",()=>{const id=store.getSetting("current-job"),job=id?store.job(id):undefined;if(!job)return null;const input=job.input as TaskInput;return {id:job.id,status:job.status,profile:input.profile??"standard",stages:Object.entries(job.stages).map(([name,value])=>({name,value}))};});
 handler("novel:status",()=>{
 const jobId=store.getSetting("current-job"),job=jobId?store.job(jobId):undefined;
 return {project,historyReview:store.pendingHistoryReview(),projects:projects(),embedding:projectConfig().embeddingModel?store.embeddingStats(projectConfig().embeddingModel!):null,volumes:store.volumes(),plan:store.plan(),working:store.workingCopy()??null,entities:store.entities(),constraints:store.constraints(),latestEvents:store.latestEvents(),usage:store.usage(jobId),findings:store.loadDraft("current")?auditCandidate(store.loadDraft("current")!,store.events(),projectConfig().minChars,projectConfig().maxChars,store.constraints()):[],chapters:store.chapterList(),documents:store.documentList(),revision:store.revision(),account:demo?"Demo · 无网络":session?.email??(session?"Connected":null),branch,branches:branchList(),branchInfo:branchInfo(),config:projectConfig(),demo,accounts:vault.profiles.map(p=>({id:p.registration.clientId,label:(p.registration.email??"ChatGPT")+" · "+p.registration.clientId.slice(-6),connected:!!p.session})),activeAccount:vault.activeId??null,draft:store.loadDraft("current")??null,job:job?{id:job.id,status:job.status,stages:Object.keys(job.stages),model:(job.input as TaskInput).model,recoverable:["failed","running","pending"].includes(job.status)&&!!(job.stages.write as {chapter?:{body?:string}}|undefined)?.chapter?.body,review:(job.stages.review as {review?:string}|undefined)?.review,included:(job.stages.context as {included?:string[]}|undefined)?.included}:null,skill:modules.map(m=>m.id)};
 });
 handler("novel:login",async a=>{
 if(demo)throw new Error("Demo mode");
 if(!safeStorage.isEncryptionAvailable()||safeStorage.getSelectedStorageBackend?.()==="basic_text")throw new Error("Secure OS credential storage unavailable");
 const selected=a?.newAccount===true?undefined:vault.profiles.find(p=>p.registration.clientId===(a?.id??vault.activeId))?.registration;
 persist(await signIn(hostId,u=>shell.openExternal(u),selected));catalog.clear();return {email:session?.email??"Connected"};
 });
 handler("novel:selectAccount",async a=>{
 if(demo)throw new Error("Demo mode");
 const p=vault.profiles.find(p=>p.registration.clientId===a);if(!p)throw new Error("Unknown account");
 if(p.session)persistVault({...vault,activeId:p.registration.clientId});
 else persist(await signIn(hostId,u=>shell.openExternal(u),p.registration));
 catalog.clear();return true;
 });
 handler("novel:forget",async()=>{
 if(!session)return {revoked:true};
 const revoked=await revoke(session);persistVault(clearActive(vault));catalog.clear();
 return {revoked};
 });
 handler("novel:models",async()=>{const models=demo?[{slug:"demo",name:"本地演示模型"}]:await listModels(await access());catalog=new Set(models.map(m=>m.slug));return models;});
 handler("novel:usage",()=>shell.openExternal("https://chatgpt.com/settings/usage"));
 handler("novel:config",a=>{if(store.loadDraft("current"))throw new Error("Finish current draft first");const config=parseProjectConfig(a);store.setSetting("project-config",JSON.stringify(config));if(project!=="legacy"&&branch==="main")writeFileSync(join(projectRoot,"title.txt"),config.title,"utf8");return true;});
 handler("novel:project",a=>{
 const id=a.create===true?library.create():requireString(a.id,100);
 if(a.create===true){
  const title=requireString(a.title,200).trim();if(!title){rmSync(library.path(id),{recursive:true,force:true});throw Error("Project title required");}
  const dest=new NovelStore(join(library.path(id),"novel.sqlite"));try{dest.setSetting("project-config",JSON.stringify(parseProjectConfig({title})));}finally{dest.close();}
  writeFileSync(join(library.path(id),"title.txt"),title,"utf8");
 }
 openProject(id);return true;
 });
 handler("novel:readChapter",a=>{if(!Number.isSafeInteger(a)||a<1)throw Error("Invalid chapter number");const c=store.chapter(a);if(!c)throw Error("Unknown chapter");return c;});
 handler("novel:readDocument",a=>{const d=store.document(requireString(a,200));if(!d)throw Error("Unknown document");return d;});
 handler("novel:volumes",a=>{store.setVolumes(a);return true;});
 handler("novel:entities",a=>{store.setEntities(a);return true;});
 handler("novel:constraints",a=>{store.setConstraints(a);return true;});
 handler("novel:embed",async()=>{const model=projectConfig().embeddingModel;if(!model)throw Error("Enable a local embedding model first");return store.buildEmbeddings(new OllamaEmbedding(model),controller?.signal,(n,total)=>progress("embedding "+n+"/"+total));});
 handler("novel:inspect",async a=>{
 const project=projectConfig(),q=requireString(a.query,12000),goal=typeof a.goal==="string"?requireString(a.goal,10000):"";const length=resolveTaskLength(goal,project,a.length),conf={...project,minChars:length.min,maxChars:length.max};
 const scenes=Array.isArray(a.scenes)?a.scenes.filter((x:unknown)=>sceneTypes.includes(x as Scene)):["daily"];
 const profile=chooseProfile(a.profile,scenes);
 return compileContext(assembleChapterRecords(store,q,goal,conf,await semantic(q+" "+goal)),conf.contextBudget,conf.tokenBudget,contextPolicy(profile));
 });
 handler("novel:versions",a=>{if(!Number.isSafeInteger(a)||a<1)throw Error("Invalid chapter number");return store.versions(a);});
 handler("novel:history",a=>{if(!Number.isSafeInteger(a)||a<0||a>store.chapterCount())throw Error("Invalid chapter number");return [...store.state(a)].flatMap(([entity,fields])=>[...fields].map(([field,value])=>({entity,field,value})));});
 handler("novel:working",a=>{
 if(a.project!==project||a.branch!==branch||a.number!==store.chapterCount()+1)throw Error("Working copy scope changed");
 store.saveWorkingCopy(requireString(a.title,500),requireString(a.body),a.number);return true;
 });
 handler("novel:importChapters",async()=>{
 const r=await dialog.showOpenDialog(win,{properties:["openFile","multiSelections"],filters:[{name:"Text",extensions:["md","txt"]}]});if(r.canceled)return 0;
 const items=r.filePaths.slice().sort((a,b)=>basename(a).localeCompare(basename(b),"zh-CN",{numeric:true})).map(path=>{
 if(statSync(path).size>1000000)throw Error("Chapter file too large");
 return parseImportedChapter(basename(path).replace(/\.[^.]+$/,""),readFileSync(path,"utf8"));
 });
 const approved=await confirmInWindow({title:"导入正式章节",action:"确认导入",message:"按文件名自然排序追加 "+items.length+" 章？",detail:items.slice(0,10).map(x=>x.title).join("\n")+"\n导入不会自动提取人物或伏笔状态。"});
 if(!approved)return 0;store.importChapters(items,true);return items.length;
 });
 handler("novel:branch",a=>{const name=requireString(a.name,40);if(a.fork===true){const path=branchPath(name);if(existsSync(path)||branchList().some(b=>b.toLowerCase()===name.toLowerCase()))throw new Error("Branch already exists");try{store.fork(path,a.through,branch);}catch(e){rmSync(path,{force:true});throw e;}}else if(!branchList().includes(name))throw new Error("Unknown branch");openBranch(name);return true;});
 handler("novel:importDocuments",async()=>{const r=await dialog.showOpenDialog(win,{properties:["openFile","multiSelections"],filters:[{name:"Text",extensions:["md","txt"]}]});if(r.canceled)return 0;let count=0;for(const path of r.filePaths){if(statSync(path).size>1000000)throw new Error("Document too large");const title=basename(path);store.putDocument("import-"+randomUUID(),title,readFileSync(path,"utf8"));count++;}return count;});
 ipcMain.handle("novel:cancel",e=>{if(e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame)throw new Error("Unauthorized IPC");controller?.abort();return true;});
 handler("novel:document",a=>{store.putDocument(requireString(a.id,200),requireString(a.title,500),requireString(a.body),a.required===true,parseKnowledgeMeta(a.meta));return true;});
 handler("novel:skill",async a=>{
  const selected=await dialog.showOpenDialog(win,{properties:["openDirectory"]});
  if(selected.canceled||!selected.filePaths[0])return false;
  const imported=importNovelSkill(selected.filePaths[0],a?.strict===true);
  store.setSetting("skill-root",selected.filePaths[0]);store.setSetting("skill-modules",JSON.stringify(imported));modules=imported;return true;
 });
 handler("novel:deepReference",async()=>{
 const skillRoot=store.getSetting("skill-root");if(!skillRoot)throw new Error("Import novel-writing Skill first");
 const r=await dialog.showOpenDialog(win,{defaultPath:join(skillRoot,"references","library"),properties:["openFile"],filters:[{name:"Markdown",extensions:["md"]}]});
 if(r.canceled||!r.filePaths[0])return false;
 modules=[...modules.filter(m=>!m.id.startsWith("deep:")),importDeepReference(skillRoot,r.filePaths[0])];
 store.setSetting("skill-modules",JSON.stringify(modules));return true;
 });
 handler("novel:clearDeep",()=>{modules=modules.filter(m=>!m.id.startsWith("deep:"));store.setSetting("skill-modules",JSON.stringify(modules));return true;});
 handler("novel:deleteDocument",a=>{store.deleteDocument(requireString(a,200));return true;});
 handler("novel:generate",async a=>{
  const model=validateModel(a.model),goal=requireString(a.goal,10000),query=requireString(a.query,2000);
  if(!goal.trim()||!sceneTypes.includes(a.scene as Scene))throw new Error("Invalid chapter task");
  if(store.loadDraft("current"))throw new Error("Confirm or discard the existing draft before starting a new task");
  chooseProfile(a.profile,[a.scene]);const p=provider(model);const vectors=await semantic(query+" "+goal);const id=startTask(store,{model,goal,query,scene:a.scene,extraScenes:Array.isArray(a.extraScenes)?a.extraScenes.filter((x:unknown)=>sceneTypes.includes(x as Scene)).slice(0,3):[],title:requireString(a.title,500),accountId:accountId(),profile:a.profile===undefined?"standard":a.profile,verifySemantics:a.verifySemantics===true,extractGraph:a.extractGraph===true,length:a.length},modules,vectors);
  return runTask(store,id,p,progress);
 });
 handler("novel:resume",async()=>{
  const id=store.getSetting("current-job"),job=id?store.job(id):undefined;
  if(!id||!job||!["running","failed","pending"].includes(job.status))throw new Error("No resumable task");
  const input=job.input as TaskInput;if(input.accountId&&input.accountId!==accountId())throw new Error("Reconnect the original account to resume");return runTask(store,id,provider(validateModel(input.model)),progress);
 });
 handler("novel:backfill",async a=>{
 const number=a.number,c=store.chapter(number);
 if(!c||!Number.isSafeInteger(number)||number<1)throw Error("Unknown chapter");
 if(store.events().some(e=>e.chapter===number))throw Error("Chapter already has confirmed state");
 const cfg=projectConfig(),compiled=compileContext(store.historicalContext(number),cfg.contextBudget,cfg.tokenBudget);
 progress("historical-extract");
 const candidate=await prepareCandidate(new BudgetProvider(provider(validateModel(a.model)),cfg.requestBudget??48000),c,store.revision(),compiled.text,store.events(),store.constraints());
 store.validateBackfill(candidate);
 return candidate;
 });
 handler("novel:backfillCommit",a=>{
  // Renderer proposes events; all evidence, revision and later state preconditions are checked again.
  const c=a.candidate as Candidate;if(!c||!Array.isArray(c.events)||c.events.length>100)throw Error("Invalid candidate");
  store.commitBackfill(c,a.approved===true);return true;
 });
 handler("novel:labImport",async()=>{const r=await dialog.showOpenDialog(win,{properties:["openFile"],filters:[{name:"Lab 历史报告",extensions:["zip","json"]}]});if(r.canceled||!r.filePaths[0])return null;const path=r.filePaths[0];if(statSync(path).size>100000000)throw Error("Report exceeds 100 MB");return importPreviousLab(readFileSync(path));});
 handler("novel:labRun",async a=>{
  const config=parseLabConfig(a),selected=selectedLabCases(config.suites,config.caseIds),live=labMaxCalls(config.suites,config.caseIds)>0,embedding=selected.some(c=>c.suite==="embedding"),needsSkill=selected.some(c=>c.suite==="benchmark"&&!c.id.endsWith("-native"));
  if(live&&!demo&&(!session||!catalog.has(config.model)))throw Error("Connect and choose a model from the account catalog");
  if(needsSkill&&(!config.includeImportedSkill||!modules.some(m=>m.id==="A")))throw Error("Import novel-writing Skill and explicitly enable it before running comparison");
  const target=await dialog.showOpenDialog(win,{properties:["openDirectory","createDirectory"]});if(target.canceled||!target.filePaths[0])return null;
  const approved=await confirmInWindow({title:"运行验收",action:"开始验收",message:live?(demo?"模拟模型验收":"真实模型验收，所选用例最多 "+labMaxCalls(config.suites,config.caseIds)+" 次请求"):"离线验收（0 次模型请求）",detail:"将执行 "+selected.length+" 项用例："+selected.map(c=>c.id).join("、")+"。\n使用独立内存数据库和合成小说；不读取正式正文、设定或凭据文件。"+(config.includeImportedSkill?" 写作对照实验将使用当前已导入的标准 Skill 模块。":"")+(embedding?" 将向本机 Ollama 发送合成资料。":"")+" 报告保存在本地，不自动上传。"});
  if(!approved)return null;
  const out=join(target.filePaths[0],"novel-lab-"+randomUUID());mkdirSync(out,{mode:0o700});
  const mode=live?(demo?"mock":"live"):embedding?"local":"offline";
  const report=await runLab({config,mode,version:app.getVersion(),signal:controller?.signal,modules:config.includeImportedSkill?modules:undefined,embeddingProvider:embedding?new OllamaEmbedding(config.embeddingModel!):undefined,
   providerFactory:live?usage=>demo?{async generate(req){
    if(req.instructions.includes("仅完成作者要求的局部修改")){const x=JSON.parse(req.context);return JSON.stringify([{quote:x.selection,replacement:"屋里静悄悄的。"}]);}
    if(req.instructions.includes("LAB_OK_731")){req.onDelta?.("LAB_OK_731");return "LAB_OK_731";}
    if(req.instructions.includes("字段 time 和 person"))return JSON.stringify({time:"冬至夜",person:"守桥人"});
    if(req.instructions.includes("语义一致性核验")){const x=JSON.parse(req.context);if(x.chapter.body.includes("完好的原来那把银剑"))return JSON.stringify([{category:"fact",quote:"完好的原来那把银剑",referenceId:"rule",referenceQuote:"银剑已永久销毁且无法修复",explanation:"与正式规则冲突"}]);return "[]";}
    if(req.instructions.includes("审稿")||req.instructions.includes("提取本章"))return "[]";
    return provider(config.model).generate(req);
   }}:new ResponsesProvider(access,config.model,fetch,controller?.signal,undefined,usage):undefined,
   onCase:id=>progress("lab:"+id),
   onUpdate:r=>{writeLabReport(out,r);if(!win.isDestroyed())win.webContents.send("novel:labProgress",{path:out,calls:r.calls,cases:r.cases.map(({data,...c})=>c),status:r.status});}
  });
  return {path:out,report:{...report,samples:report.samples.map(s=>({id:s.id,body:""})),cases:report.cases.map(({data,...c})=>c),requests:report.requests.map(({outputPreview,...r})=>r),mapping:[]}};
 });
 handler("novel:benchmark",async a=>{
  const model=validateModel(a.model),mode=a.mode as BenchMode,task=benchmarkTasks.find(t=>t.id===a.task);
  if(!task||!["native","full","adaptive"].includes(mode))throw Error("Invalid benchmark");
  if(!demo&&mode!=="native"&&!modules.some(m=>m.id==="A"))throw Error("Import actual Skill before benchmark");
  const target=await dialog.showOpenDialog(win,{properties:["openDirectory","createDirectory"]});if(target.canceled||!target.filePaths[0])return null;
  const approved=await confirmInWindow({title:"独立匿名测试",action:"开始测试",message:"本次测试最多调用模型 "+maxBenchCalls(mode)+" 次，不读取当前小说正文或知识库。",detail:"结果存入独立目录，真实模型请求消耗订阅额度。"});
  if(!approved)return null;
  const id=randomUUID(),out=join(target.filePaths[0],"benchmark-"+id);mkdirSync(out);
  const privateDir=join(out,"private");mkdirSync(privateDir);
  writeFileSync(join(privateDir,"mapping.json"),JSON.stringify({id,task:task.id,mode,model,demo,status:"running"}));
  const p=new BudgetProvider(provider(model),projectConfig().requestBudget??48000);
  progress("benchmark");
  try{
   const body=await runBenchmark(p,task,mode,modules,(name,text)=>writeFileSync(join(privateDir,name+".txt"),text));
   writeFileSync(join(out,id+".md"),body);
   writeFileSync(join(privateDir,"mapping.json"),JSON.stringify({id,task:task.id,mode,model,demo,status:"completed"}));
   return {id,path:out};
  }catch(e){writeFileSync(join(privateDir,"mapping.json"),JSON.stringify({id,task:task.id,mode,model,demo,status:"failed"}));throw e;}
 });
 handler("novel:recover",()=>{const id=store.getSetting("current-job");if(!id)throw Error("No interrupted task");return store.recoverJob(id);});
 handler("novel:discard",()=>{const id=store.getSetting("current-job");store.discardDraft("current",id);return true;});
 handler("novel:prepare",async a=>{
  const old=store.loadDraft("current");if(!old)throw new Error("No draft");if(old.expectedRevision!==store.revision()&&a.rebase!==true)throw new Error("Draft is stale; explicitly revalidate against current canon");
  const chapter={...old.chapter,body:requireString(a.body),title:requireString(a.title,500)};
  const p=new BudgetProvider(provider(validateModel(a.model)),projectConfig().requestBudget??48000),compiled=compileContext(store.context(requireString(a.query,2000),projectConfig().recentChapters,true),projectConfig().contextBudget,projectConfig().tokenBudget);
  progress("review");
  const review=await p.generate({instructions:structuredReviewPrompt,context:JSON.stringify({references:compiled.text,chapter})});
  progress("extract");
  const c={...await prepareCandidate(p,chapter,store.revision(),compiled.text,store.events(),store.constraints()),length:old.length,review,included:compiled.included,trace:compiled.trace,estimatedTokens:compiled.estimatedTokens,report:parseReview(review,chapter.body)};
  store.saveDraft("current",c);return {candidate:c,review,included:compiled.included,findings:auditCandidate(c,store.events(),projectConfig().minChars,projectConfig().maxChars,store.constraints())};
 });
 handler("novel:revise",async a=>{
 const old=store.loadDraft("current");if(!old||old.expectedRevision!==store.revision())throw new Error("No current draft or draft is stale");
 const p=new BudgetProvider(provider(validateModel(a.model)),projectConfig().requestBudget??48000),body=requireString(a.body),title=requireString(a.title,500);
 const context=compileContext(store.context(requireString(a.query,2000),projectConfig().recentChapters,true),projectConfig().contextBudget,projectConfig().tokenBudget).text;
 progress("write");
 const selection=typeof a.selection==="string"?requireString(a.selection,10000):"";
 const feedback=requireString(a.feedback,10000);
 let revised:string;
 if(selection){
  if(!body.includes(selection)||body.indexOf(selection)!==body.lastIndexOf(selection))throw Error("选择的正文片段必须唯一");
  const raw=await p.generate({instructions:"只返回 JSON 数组，每项 quote 和 replacement。仅修改作者选中的原文片段，quote 必须逐字相同。",context:JSON.stringify({context,body,selection,feedback})});
  revised=applyEdits(body,raw,[selection]);
 }else revised=await p.generate({instructions:"按作者指定意见修改小说正文。保留未涉及的段落与事实，只输出完整正文。",context:JSON.stringify({context,body,feedback})});
 progress("review");
 const review=await p.generate({instructions:structuredReviewPrompt,context:JSON.stringify({context,body:revised})});
 progress("extract");
 const c={...await prepareCandidate(p,{...old.chapter,title,body:revised},old.expectedRevision,context,store.events(),store.constraints()),length:old.length,review,report:parseReview(review,revised)};
 store.saveDraft("current",c);return {candidate:c,review,findings:auditCandidate(c,store.events(),projectConfig().minChars,projectConfig().maxChars,store.constraints())};
 });
 handler("novel:quickEdit",async a=>{const body=requireString(a.body),title=requireString(a.title,500),selection=requireString(a.selection,10000),feedback=requireString(a.feedback,10000),cfg=projectConfig();const records=assembleChapterRecords(store,requireString(a.query,2000),feedback,cfg);const context=compileContext(records,cfg.contextBudget,cfg.tokenBudget,contextPolicy("quick")).text;progress("quick-edit");const revised=await targetedRevision(new BudgetProvider(provider(validateModel(a.model)),cfg.requestBudget??48000),body,selection,feedback,context);return revised;});
 handler("novel:semanticAudit",async a=>{const c=store.loadDraft("current");if(!c||c.expectedRevision!==store.revision())throw Error("Stale draft");const cfg=projectConfig(),records=assembleChapterRecords(store,requireString(a.query,2000),requireString(a.goal,10000),cfg);const compiled=compileContext(records,cfg.contextBudget,cfg.tokenBudget);const included=new Set(compiled.included);progress("semantic-audit");const report=await semanticAudit(new BudgetProvider(provider(validateModel(a.model)),cfg.requestBudget??48000),c,records.filter(r=>included.has(r.id)&&r.layer!=="outline"&&!r.text.startsWith("[未来规划")));const next={...c,semanticAudit:report};store.saveDraft("current",next);return {candidate:next,review:next.review,included:next.included,findings:auditCandidate(next,store.events(),cfg.minChars,cfg.maxChars,store.constraints())};});
 handler("novel:draftGraph",async a=>{
 const c=store.loadDraft("current");if(!c||c.expectedRevision!==store.revision())throw Error("Stale or missing draft");
 if(a.remove===true){const {graph,...without}=c;store.saveDraft("current",without);return {candidate:without,findings:auditCandidate(without,store.events(),projectConfig().minChars,projectConfig().maxChars,store.constraints())};}
 progress("graph-extract");const next=await prepareDraftGraph(store,new BudgetProvider(provider(validateModel(a.model)),projectConfig().requestBudget??48000),c);
 const warnings=store.validateCandidateGraph(next).map(i=>({code:i.code,severity:i.severity,message:i.message}));
 store.saveDraft("current",next);return {candidate:next,review:next.review,included:next.included,findings:[...auditCandidate(next,store.events(),projectConfig().minChars,projectConfig().maxChars,store.constraints()),...warnings]};
 });
 handler("novel:events",a=>{
 const old=store.loadDraft("current");if(!old||old.expectedRevision!==store.revision())throw new Error("No current draft or stale draft");
 if(!Array.isArray(a.events)||a.events.length>100)throw new Error("Invalid event list");
 const events=a.events.map((raw:any):NarrativeEvent=>{
  const e=raw as NarrativeEvent;
  return {id:requireString(e.id,100),chapter:old.chapter.number,entityId:requireString(e.entityId,200),field:requireString(e.field,200),value:requireString(e.value,10000),kind:e.kind,previousValue:e.previousValue===undefined?undefined:requireString(e.previousValue,10000),observedPreviousValue:e.observedPreviousValue===undefined?undefined:requireString(e.observedPreviousValue,10000),source:{chapterId:String(old.chapter.number),quote:requireString(e.source?.quote,10000)},status:"draft"};
 });
 const chapter=a.body===undefined?old.chapter:{...old.chapter,title:requireString(a.title,500),body:requireString(a.body)};
 const c={...old,chapter,events};const findings=auditCandidate(c,store.events(),projectConfig().minChars,projectConfig().maxChars,store.constraints());
 if(findings.some(f=>f.severity==="error"))throw new Error("Event list violates canon or lacks evidence");
 store.saveDraft("current",c);return {candidate:c,findings};
 });
 handler("novel:commit",a=>{
  const c=store.loadDraft("current");if(!c||a.approved!==true||requireString(a.body)!==c.chapter.body||requireString(a.title,500)!==c.chapter.title)throw new Error("Confirm the exact audited draft");
  if(auditCandidate(c,store.events(),projectConfig().minChars,projectConfig().maxChars,store.constraints()).some(f=>f.severity==="error"))throw new Error("Draft has blocking findings");
  store.commit("current",true,store.getSetting("current-job"));return store.chapterList();
 });
 handler("novel:saveChapter",a=>{
  if(a.approved!==true)throw Error("请确认保存章节。");
  const revision=store.revision();
  if(a.revision!==revision)throw Error("小说已更新。请检查当前章节后再保存。");
  const number=a.number,title=requireString(a.title,500),body=requireString(a.body);
  if(!Number.isSafeInteger(number)||number<1||!title.trim()||!body.trim())throw Error("请填写章节标题和正文。");
  const chapter={number,title,body};
  const original=store.chapter(number);
  if(original){
   if(original.title===title&&original.body===body)return original;
   const verified=a.evidence as Candidate|undefined;
   if(verified&&(verified.expectedRevision!==revision||verified.chapter?.number!==number||
      verified.chapter.title!==title||verified.chapter.body!==body||
      !Array.isArray(verified.events)||verified.events.length>100))throw Error("核对内容已过期，请重新核对正文。");
   const events=verified?.events??store.events().filter(event=>event.chapter===number);
   if(events.some(event=>!body.includes(event.source.quote)))throw Error("修改移除了正式状态记录引用的原文。请保留这段证据，或在审阅侧栏重新核对状态。");
   store.reviseCanon({chapter,events:events.map(event=>({...event,status:"draft"})),expectedRevision:revision},true,true);
   return chapter;
  }
  if(number!==store.chapterCount()+1)throw Error("章节顺序已更新。请重新打开当前新章。");
  const draft=store.loadDraft("current");
  if(draft?.events.some(event=>!body.includes(event.source.quote)))throw Error("有状态提议引用了被修改的原文。请在审阅侧栏更新提议后保存。");
  const candidate:Candidate={...draft,chapter,events:draft?.events??[],expectedRevision:revision};
  const config=projectConfig();
  const findings=auditCandidate(candidate,store.events(),config.minChars,config.maxChars,store.constraints());
  const blocking=findings.find(finding=>finding.severity==="error");
  if(blocking)throw Error(blocking.message);
  store.commit("current",true,store.getSetting("current-job"),candidate);
  return chapter;
 });
 handler("novel:manual",a=>{
  const jobId=store.getSetting("current-job"),job=jobId?store.job(jobId):undefined,old=store.loadDraft("current");
  if(job&&["pending","running","failed","awaiting_approval"].includes(job.status)&&(job.input as TaskInput).model!=="manual")throw Error("Discard or finish the current model task first");
  const title=requireString(a.title,500),body=requireString(a.body);
  if(!title.trim()||!body.trim())throw Error("Enter a title and manuscript");
  const same=old?.chapter.body===body&&old.chapter.title===title&&old.expectedRevision===store.revision();
  const c:Candidate={chapter:{number:store.chapters().length+1,title,body},events:same?old.events:[],expectedRevision:store.revision(),review:"手动稿件：未执行模型审稿或自动事件提取。请自行补充状态变更。"};
  const id=job&&(job.input as TaskInput).model==="manual"&&job.status==="awaiting_approval"?job.id:randomUUID();
  if(!store.job(id))store.beginJob(id,{model:"manual"});store.setSetting("current-job",id);store.saveDraft("current",c);store.setJobStatus(id,"awaiting_approval");
  return {candidate:c,review:c.review,findings:auditCandidate(c,store.events(),projectConfig().minChars,projectConfig().maxChars,store.constraints())};
 });
 handler("novel:revisionBatches",()=>store.revisionBatches());
 handler("novel:rollbackBatch",a=>store.restoreRevisionBatch(a.id,a.revision,a.approved===true));
 handler("novel:bookArchive",async()=>{const r=await dialog.showSaveDialog(win,{defaultPath:"novel-book.json",filters:[{name:"Novel Runtime book",extensions:["json"]}]});if(r.canceled||!r.filePath)return false;const branches=branchList().map(name=>{if(name===branch)return {name,archive:store.archiveRows()};const other=new NovelStore(branchPath(name));try{return {name,archive:other.archiveRows()};}finally{other.close();}});const content=JSON.stringify(parseBookArchive({format:"novel-runtime/book-v1",title:projectConfig().title,activeBranch:branch,branches}));if(Buffer.byteLength(content)>100000000)throw Error("Book archive exceeds 100 MB");const tmp=r.filePath+".tmp-"+randomUUID();try{writeFileSync(tmp,content,{encoding:"utf8",flag:"wx",mode:0o600});renameSync(tmp,r.filePath);}finally{rmSync(tmp,{force:true});}return true;});
 handler("novel:bookRestore",async()=>{const r=await dialog.showOpenDialog(win,{properties:["openFile"],filters:[{name:"Novel Runtime book",extensions:["json"]}]});if(r.canceled||!r.filePaths[0])return false;const file=r.filePaths[0];if(statSync(file).size>100000000)throw Error("Book archive exceeds 100 MB");const book=parseBookArchive(JSON.parse(readFileSync(file,"utf8")));const id=library.create(),root=library.path(id);try{mkdirSync(join(root,"branches"),{recursive:true,mode:0o700});for(const b of book.branches){const path=b.name==="main"?join(root,"novel.sqlite"):join(root,"branches",b.name+".sqlite");const target=new NovelStore(path);try{target.restoreArchive(b.archive);}finally{target.close();}}writeFileSync(join(root,"title.txt"),book.title,"utf8");}catch(e){rmSync(root,{recursive:true,force:true});throw e;}openProject(id);if(book.activeBranch!=="main")openBranch(book.activeBranch);return true;});
 handler("novel:archive",async()=>{const r=await dialog.showSaveDialog(win,{defaultPath:"novel-archive.json",filters:[{name:"Novel Runtime archive",extensions:["json"]}]});if(r.canceled||!r.filePath)return false;const content=JSON.stringify(store.archiveRows());if(Buffer.byteLength(content)>100000000)throw Error("Archive exceeds 100 MB");const tmp=r.filePath+".tmp-"+randomUUID();try{writeFileSync(tmp,content,{encoding:"utf8",flag:"wx",mode:0o600});renameSync(tmp,r.filePath);}finally{rmSync(tmp,{force:true});}return true;});
 handler("novel:backup",async()=>{const r=await dialog.showSaveDialog(win,{defaultPath:"novel-project.json",filters:[{name:"Novel Runtime project",extensions:["json"]}]});if(r.canceled||!r.filePath)return false;writeFileSync(r.filePath,JSON.stringify(exportProject(store),null,2),"utf8");return true;});
 handler("novel:restore",async a=>{
  const name=requireString(a.name,40),path=branchPath(name);if(existsSync(path)||branchList().some(b=>b.toLowerCase()===name.toLowerCase()))throw Error("Branch already exists");
  const r=await dialog.showOpenDialog(win,{properties:["openFile"],filters:[{name:"Novel Runtime project",extensions:["json"]}]});if(r.canceled||!r.filePaths[0])return false;
  const file=r.filePaths[0];if(statSync(file).size>100000000)throw Error("Backup exceeds 100 MB");
  let target:NovelStore|undefined;
  try{target=new NovelStore(path);const raw=JSON.parse(readFileSync(file,"utf8"));if(raw?.format==="novel-runtime/archive-v1")target.restoreArchive(raw);else restoreProject(target,raw);target.close();target=undefined;}catch(e){target?.close();rmSync(path,{force:true});throw e;}
  openBranch(name);return true;
 });
 handler("novel:deleteChapter",async a=>{
  if(a?.approved!==true||a.project!==project||a.branch!==branch)throw Error("Confirm current chapter removal");
  const n=a.number,reason=store.canRemoveLastChapter(n,a.revision);if(reason)throw Error(reason);
  const approved=await confirmInWindow({title:"删除正式章节",action:"确认安全回退",destructive:true,message:"回退末尾第 "+n+" 章？此操作会从当前史实移除该章及其状态。",detail:"操作前会自动创建完整分支 JSON 备份。其他章节不会重新编号。"});
  if(!approved)return null;
  const archiveDir=join(projectRoot,"deleted-chapter-archives");mkdirSync(archiveDir,{recursive:true,mode:0o700});
  const path=join(archiveDir,"chapter-"+n+"-"+randomUUID()+".json"),content=JSON.stringify(store.archiveRows());
  if(Buffer.byteLength(content)>100000000)throw Error("Archive exceeds 100 MB");
  writeFileSync(path,content,{encoding:"utf8",flag:"wx",mode:0o600});
  store.removeLastChapter(n,a.revision,true);
  return {path};
 });
 handler("novel:archiveBranch",async a=>{
  const name=requireString(a?.name,40);
  if(a.approved!==true||a.project!==project||a.branch!==branch||a.revision!==store.revision()||name==="main"||name===branch||!branchList().includes(name))throw Error("Only an inactive non-main branch can be archived");
  if(branchInfo().some(b=>b.parent===name))throw Error("Archive descendant branches first");
  if(!(await confirmInWindow({title:"归档剧情分支",action:"归档分支",destructive:true,message:"将 "+name+" 从当前书架的活跃分支移除？",detail:"原 SQLite 文件会移入归档目录，另保存可通过恢复备份入口读取的 JSON。"})))return null;
  const file=branchPath(name),folder=join(projectRoot,"archived-branches");mkdirSync(folder,{recursive:true,mode:0o700});
  const target=new NovelStore(file);let content:string;try{content=JSON.stringify(target.archiveRows());}finally{target.close();}
  if(Buffer.byteLength(content)>100000000)throw Error("Archive exceeds 100 MB");
  if(existsSync(file+"-wal")||existsSync(file+"-shm")||existsSync(file+"-journal"))throw Error("Branch is in use; retry after closing it");
  const id=randomUUID(),path=join(folder,name+"-"+id+".json");
  writeFileSync(path,content,{encoding:"utf8",flag:"wx",mode:0o600});
  renameSync(file,join(folder,name+"-"+id+".sqlite"));return {path};
 });
 handler("novel:archiveProject",async a=>{
  const id=requireString(a?.id,100);
  if(a.approved!==true||id==="legacy"||id===project||!library.ids().includes(id))throw Error("Only an inactive non-legacy project can be archived");
  if(!(await confirmInWindow({title:"归档小说工程",action:"归档工程",destructive:true,message:"将所选小说移出本地书架？",detail:"会保留完整工程目录和所有分支 JSON 备份，可通过恢复整本小说重新打开。"})))return null;
  const source=library.path(id),archiveDir=join(root,"archived-projects");mkdirSync(archiveDir,{recursive:true,mode:0o700});
  const names=["main",...readdirSync(join(source,"branches")).filter(n=>n.endsWith(".sqlite")).map(n=>n.slice(0,-7))];
  const branches=names.map(name=>{if(!validBranchName(name))throw Error("Invalid archived branch");const path=name==="main"?join(source,"novel.sqlite"):join(source,"branches",name+".sqlite");const db=new NovelStore(path);try{return {name,archive:db.archiveRows()};}finally{db.close();}});
  const titleFile=join(source,"title.txt"),title=existsSync(titleFile)?readFileSync(titleFile,"utf8"):id,content=JSON.stringify(parseBookArchive({format:"novel-runtime/book-v1",title,activeBranch:"main",branches}));
  if(Buffer.byteLength(content)>100000000)throw Error("Book archive exceeds 100 MB");
  const key=id+"-"+randomUUID(),path=join(archiveDir,key+".json");
  writeFileSync(path,content,{encoding:"utf8",flag:"wx",mode:0o600});
  renameSync(source,join(archiveDir,key));return {path};
 });
 handler("novel:exportChapter",async n=>{if(!Number.isSafeInteger(n)||n<1)throw Error("Invalid chapter number");const chapter=store.chapter(n);if(!chapter)throw Error("Unknown chapter");const r=await dialog.showSaveDialog(win,{defaultPath:"chapter-"+n+".md",filters:[{name:"Markdown",extensions:["md"]}]});if(r.canceled||!r.filePath)return false;writeFileSync(r.filePath,"# "+chapter.title+"\n\n"+chapter.body,"utf8");return true;});
 handler("novel:export",async()=>{const r=await dialog.showSaveDialog(win,{defaultPath:"novel.md",filters:[{name:"Markdown",extensions:["md"]}]});if(r.canceled||!r.filePath)return false;writeFileSync(r.filePath,store.chapters().map(c=>"# "+c.title+"\n\n"+c.body).join("\n\n"),"utf8");return true;});
 win.loadFile(join(dir,"index.html"));
}).catch(e=>{console.error("Application startup failed:",e instanceof Error?e.message:String(e));if(!demo)dialog.showErrorBox("Novel Runtime 启动失败","无法安全打开小说工程："+(e instanceof Error?e.message:String(e))+"。原有数据库不会被自动覆盖。请检查本地备份。");app.exit(1);});
app.on("window-all-closed",()=>{updates?.stop();controller?.abort();store?.close();app.quit();});
