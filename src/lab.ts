import {randomUUID} from "node:crypto";
import {NovelStore,type Candidate} from "./store.js";
import {startTask,runTask} from "./production.js";
import {compileContext,estimateTokens} from "./context.js";
import {BudgetProvider,ResponsesProvider,InferenceError,type InferenceDiagnostic,type ModelProvider,type GenerateRequest,type Usage} from "./provider.js";
import {prepareCandidate} from "./chapter-pipeline.js";
import {auditCandidate} from "./audit.js";
import {parseStoryGraph,auditStoryGraph} from "./story-graph.js";
import {semanticAudit} from "./semantic-audit.js";
import {benchmarkTasks,runBenchmark,maxBenchCalls,type BenchMode} from "./benchmark.js";
import {baseline,type SkillModule} from "./skills.js";
import {targetedRevision} from "./targeted-revision.js";
import type {EmbeddingProvider} from "./semantic.js";
import type {Finding} from "./audit.js";
import {labCases,labSuites,labMaxCalls,selectedLabCases,type LabSuite} from "./lab-catalog.js";
export {labSuites,labMaxCalls,type LabSuite} from "./lab-catalog.js";
export interface LabConfig {suites:LabSuite[];maxCalls:number;model:string;includeImportedSkill:boolean;embeddingModel?:string;caseIds?:string[];sourceRunId?:string;}
export interface LabCase {id:string;suite:LabSuite;status:"pass"|"fail"|"skip"|"blocked";ms:number;calls:number;detail:string;data?:unknown;findings?:Finding[];}
export interface LabRequest {caseId:string;stage:string;ms:number;estimatedInput:number;outputChars?:number;status:"ok"|"error";usage?:Usage;error?:string;outputPreview?:string;diagnostic?:InferenceDiagnostic;}
export interface LabReport {format:"novel-runtime/lab-v1";id:string;started:string;finished?:string;mode:"offline"|"mock"|"live"|"local";model:string;config:LabConfig;calls:number;cases:LabCase[];requests:LabRequest[];samples:{id:string;body:string}[];mapping:{id:string;task:string;mode:BenchMode}[];status:"running"|"completed"|"cancelled";platform:string;version:string;}
export function parseLabConfig(raw:unknown):LabConfig {
 if(!raw||typeof raw!=="object")throw Error("Invalid lab options");
 const x=raw as LabConfig;
 if(!Array.isArray(x.suites)||!x.suites.length||x.suites.some(s=>!labSuites.includes(s))||new Set(x.suites).size!==x.suites.length||![0,20,60].includes(x.maxCalls)||typeof x.model!=="string"||x.model.length>200||typeof x.includeImportedSkill!=="boolean")throw Error("Invalid lab options");
 if(x.caseIds!==undefined&&(!Array.isArray(x.caseIds)||!x.caseIds.length||x.caseIds.length>labCases.length||new Set(x.caseIds).size!==x.caseIds.length||x.caseIds.some(id=>!labCases.some(c=>c.id===id&&x.suites.includes(c.suite)))))throw Error("Invalid selected case IDs");
 if(x.sourceRunId!==undefined&&(typeof x.sourceRunId!=="string"||!/^[a-f0-9-]{36}$/i.test(x.sourceRunId)))throw Error("Invalid source run ID");
 if(labMaxCalls(x.suites,x.caseIds)>0&&(!x.maxCalls||!x.model.trim()))throw Error("Live suites require a model and request budget");
 if(selectedLabCases(x.suites,x.caseIds).some(c=>c.suite==="embedding")&&(typeof x.embeddingModel!=="string"||!/^[a-zA-Z0-9_.:/-]{1,100}$/.test(x.embeddingModel)||/cloud/i.test(x.embeddingModel)))throw Error("Select a local embedding model");
 return {suites:x.suites,maxCalls:x.maxCalls,model:x.model,includeImportedSkill:x.includeImportedSkill,...(selectedLabCases(x.suites,x.caseIds).some(c=>c.suite==="embedding")?{embeddingModel:x.embeddingModel}:{}),...(x.caseIds?{caseIds:[...x.caseIds]}:{}),...(x.sourceRunId?{sourceRunId:x.sourceRunId}:{})};
}
const check=(ok:unknown,detail:string)=>{if(!ok)throw Error("ASSERT: "+detail);};
function expectedFailure(fn:()=>unknown){try{fn();}catch{return;}throw Error("ASSERT: expected rejection");}
async function expectedReject(fn:()=>Promise<unknown>){try{await fn();}catch{return;}throw Error("ASSERT: expected rejection");}
function safeError(e:unknown){
 const m=e instanceof Error?e.message:"";
 if(m.startsWith("ASSERT: "))return m.slice(0,500);
 if(e instanceof InferenceError){
  const d=e.diagnostic;
  if(d.httpStatus===429||d.code==="subscription_sharing_usage_limit_exceeded")return "quota-or-rate-limit";
  if(d.httpStatus===401||d.phase==="authorization")return "authorization";
  if(d.httpStatus===403)return "permission-or-policy";
  if(d.httpStatus===503||d.code==="subscription_sharing_usage_unavailable"||d.code==="subscription_sharing_user_unavailable")return "service-unavailable";
  if(d.code==="AbortError")return "cancelled";
  return [d.phase,d.httpStatus?"HTTP "+d.httpStatus:"",d.code??"",d.param?"param="+d.param:""].filter(Boolean).join(" / ");
 }
 if(/HTTP 429|quota/i.test(m))return "quota-or-rate-limit";
 if(/HTTP 401|Connect ChatGPT/i.test(m))return "authorization";
 if(/aborted|aborterror/i.test(m))return "cancelled";
 if(/budget/i.test(m))return "budget";
 if(/JSON|unexpected token/i.test(m))return "invalid-json";
 if(/evidence|quote/i.test(m))return "invalid-evidence";
 if(/precondition|constraint/i.test(m))return "state-conflict";
 return "execution-error";
}
function fixture(db:NovelStore,count=300){
 db.importChapters(Array.from({length:count},(_,i)=>({title:"测试章 "+(i+1),body:i===2?"阿澄承诺在冬至夜将青铜钥匙交给守桥人。":i===9?"阿澄将银剑遗失在河底。":"渡口日常，船只按时靠岸。"+i})),true);
 db.putDocument("rule","正式规则","银剑已经遗失。阿澄不知道密室口令。",true);
 db.putDocument("discarded","废弃资料","青铜钥匙被销毁；口令是废弃口令。",false,{status:"rejected",category:"world",effectiveChapter:0});
 db.setConstraints([{id:"lost-sword",type:"enum",entity:"阿澄",field:"weapon",values:["遗失"]}]);
}
function localProvider():ModelProvider{return {async generate(req){
 if(req.instructions.includes("叙事图谱增量"))return "{}";
 if(req.instructions.includes("语义一致性核验"))return "[]";
 if(req.instructions.includes("提取本章"))return "[]";
 if(req.instructions.includes("审稿"))return "[]";
 if(req.instructions.includes("拟定"))return "回到渡口，等待天亮。";
 return "阿澄回到渡口。";
}};}
export interface LabOptions {config:LabConfig;mode:LabReport["mode"];provider?:ModelProvider;providerFactory?:(usage:(u:Usage,tag?:string)=>void)=>ModelProvider;modules?:SkillModule[];embeddingProvider?:EmbeddingProvider;signal?:AbortSignal;version:string;onUpdate?:(report:LabReport)=>void;onCase?:(id:string)=>void;}
export async function runLab(opts:LabOptions){
 const config=parseLabConfig(opts.config);
 const report:LabReport={format:"novel-runtime/lab-v1",id:randomUUID(),started:new Date().toISOString(),mode:opts.mode,model:config.model,config,calls:0,cases:[],requests:[],samples:[],mapping:[],status:"running",platform:process.platform+" "+process.arch,version:opts.version};
 const update=()=>opts.onUpdate?.(report);let stopped=false,current="",stopReason="provider unavailable";
 const provider=opts.providerFactory?.((usage,tag)=>{const i=Number(tag?.replace(/^lab:/,""));if(Number.isSafeInteger(i)&&report.requests[i])report.requests[i].usage=usage;})??opts.provider;
 let failureSnapshot:unknown;let failureFindings:Finding[]|undefined;
 const requestProvider:ModelProvider={async generate(req:GenerateRequest){
  opts.signal?.throwIfAborted();
  if(!provider||report.calls>=config.maxCalls||stopped)throw Error("Lab request budget exhausted");
  const t=Date.now(),entry:LabRequest={caseId:current,stage:req.usageTag??(req.instructions.includes("提取本章")?"extract":req.instructions.includes("叙事图谱增量")?"graph":req.instructions.includes("语义一致性核验")?"semantic-audit":req.instructions.includes("审稿")?"review":req.instructions.includes("拟定")||req.instructions.includes("规划短篇")?"plan":req.instructions.includes("quote")?"edit":"write"),ms:0,estimatedInput:estimateTokens(req.instructions)+estimateTokens(req.context)+64,status:"error"};
  const tag="lab:"+report.requests.length;report.calls++;report.requests.push(entry);update();
  try{const out=await provider.generate({...req,usageTag:tag,signal:opts.signal??req.signal});entry.status="ok";entry.outputChars=out.length;entry.outputPreview=out.slice(0,16000);return out;}
  catch(e){entry.error=safeError(e);if(e instanceof InferenceError)entry.diagnostic=e.diagnostic;if(["quota-or-rate-limit","authorization","permission-or-policy","service-unavailable","cancelled"].includes(entry.error)){stopped=true;stopReason=entry.error;}throw e;}
  finally{entry.ms=Date.now()-t;update();}
 }};
 const bounded=new BudgetProvider(requestProvider,48000);
 async function test(id:string,suite:LabSuite,cost:number,fn:()=>Promise<unknown>|unknown){
  if(!selectedLabCases(config.suites,config.caseIds).some(c=>c.id===id&&c.suite===suite))return;
  if(!labCases.some(c=>c.id===id&&c.cost===cost))throw Error("Lab catalog cost mismatch: "+id);
  current=id;failureSnapshot=undefined;failureFindings=undefined;opts.onCase?.(id);const start=Date.now(),before=report.calls;
  let row:LabCase={id,suite,status:"pass",ms:0,calls:0,detail:"assertions passed"};
  if(opts.signal?.aborted||cost&&stopped)row={...row,status:"blocked",detail:opts.signal?.aborted?"cancelled":stopReason};
  else if(cost>config.maxCalls-report.calls)row={...row,status:"skip",detail:"insufficient remaining request budget"};
  else try{row.data=await fn();}catch(e){const error=safeError(e);row={...row,status:opts.signal?.aborted||stopped?"blocked":"fail",detail:error,data:failureSnapshot,findings:failureFindings};}
  if(id==="live-stream"&&row.status!=="pass"){stopped=true;stopReason="connection probe did not pass: "+row.detail;}
  row.ms=Date.now()-start;row.calls=report.calls-before;report.cases.push(row);update();
 }
 async function dbCase<T>(fn:(db:NovelStore)=>Promise<T>|T){const db=new NovelStore(":memory:");try{return await fn(db);}catch(e){try{failureSnapshot=db.archiveRows();}catch{}throw e;}finally{db.close();}}
 update();
 await test("offline-retrieval","offline",0,()=>dbCase(db=>{fixture(db);const c=compileContext(db.context("青铜钥匙 守桥人",2,true),16000,8000);check(c.text.includes("冬至夜将青铜钥匙交给守桥人"),"distant clue missing");check(!c.text.includes("废弃口令"),"rejected knowledge leaked");return {included:c.included,trace:c.trace,estimatedTokens:c.estimatedTokens};}));
 await test("offline-state-transaction","offline",0,()=>dbCase(db=>{fixture(db,12);const c:Candidate={chapter:{number:13,title:"错误",body:"阿澄拿出银剑。"},expectedRevision:db.revision(),events:[{id:"e",chapter:13,entityId:"阿澄",field:"weapon",value:"持有",source:{chapterId:"13",quote:"拿出银剑"},status:"draft"}]};check(auditCandidate(c,db.events(),1,100,db.constraints()).some(x=>x.code==="rule:lost-sword"),"lost weapon rule missed");db.saveDraft("current",c);const rev=db.revision();expectedFailure(()=>db.commit("current",true));check(db.chapterCount()===12&&db.revision()===rev,"failed commit mutated canon");return {revision:rev};}));
 await test("offline-knowledge-boundary","offline",0,()=>{const g=parseStoryGraph({points:[{id:"a",title:"使用口令",chapter:1,tick:1,actors:["阿澄"],causes:[],quote:"使用口令"},{id:"b",title:"获知口令",chapter:2,tick:2,actors:["阿澄"],causes:[],quote:"获知口令"}],revelations:[{id:"r",person:"阿澄",fact:"口令",point:"b",sourcePoint:"b"}],knowledgeUses:[{id:"u",person:"阿澄",fact:"口令",point:"a"}]});const issues=auditStoryGraph(g,n=>n===1?"使用口令":"获知口令",2);check(issues.some(i=>i.code==="knowledge-boundary"&&i.severity==="error"),"knowledge leak missed");return issues;});
 await test("offline-archive-summary","offline",0,()=>dbCase(db=>{fixture(db,12);db.saveSummary({id:"s",start:1,end:3,text:"冬至承诺"},db.revision(),true);db.saveWorkingCopy("测试草稿","未完成",13);const copy=new NovelStore(":memory:");try{copy.restoreArchive(db.archiveRows());check(copy.workingCopy()?.body==="未完成"&&copy.chapterCount()===12,"archive roundtrip");copy.reviseCanon({chapter:{number:3,title:"改写",body:"承诺已修改"},events:[],expectedRevision:copy.revision()},true);check(!copy.summaryStatus()[0].valid,"stale summary still valid");return {chapters:copy.chapterCount(),summaryValid:false};}finally{copy.close();}}));
 await test("offline-proposal-gate","offline",0,()=>dbCase(db=>{const rev=db.revision();db.saveProposal("p",{id:"p",revision:rev,description:"测试",change:{kind:"knowledge",documents:[{id:"new",title:"新设定",body:"月光",required:false,status:"proposed",category:"world",effectiveChapter:0}]}});check(!db.document("new"),"proposal applied before approval");expectedFailure(()=>db.applyProposal("p",false));check(!db.document("new")&&db.revision()===rev,"rejected approval mutated store");db.applyProposal("p",true);check(db.document("new")?.body==="月光","approved proposal not applied");return {approvalRequired:true};}));
 await test("offline-batch-rollback","offline",0,()=>dbCase(db=>{db.importChapters([{title:"一",body:"她持剑"},{title:"二",body:"她回家"}],true);const rev=db.revision(),a:Candidate={chapter:{number:1,title:"一",body:"她持刀"},events:[],expectedRevision:rev},b:Candidate={chapter:{number:2,title:"二",body:"她回家"},events:[{id:"bad",chapter:2,entityId:"她",field:"武器",value:"刀",status:"draft",source:{chapterId:"2",quote:"不存在"}}],expectedRevision:rev};expectedFailure(()=>db.reviseBatch([a,b],rev,true));check(db.chapter(1)?.body==="她持剑"&&db.revision()===rev,"batch was not atomic");return {originalPreserved:true};}));
 await test("offline-invalid-output","offline",0,async()=>{await expectedReject(()=>prepareCandidate({async generate(){return "not JSON";}},{number:1,title:"测试",body:"阿澄回家。"},0,""));await expectedReject(()=>prepareCandidate({async generate(){return JSON.stringify([{entityId:"阿澄",field:"weapon",value:"剑",quote:"不存在"}]);}},{number:1,title:"测试",body:"阿澄回家。"},0,""));return {invalidJsonRejected:true,unfoundedEvidenceRejected:true};});
 await test("offline-stream-fault","offline",0,async()=>{const mock:typeof fetch=async()=>new Response("data: {\"type\":\"response.output_text.delta\",\"delta\":\"半截\"}\n\n");const p=new ResponsesProvider(async()=>"synthetic","fixture",mock);await expectedReject(()=>p.generate({instructions:"test",context:"test"}));return {incompleteStreamRejected:true};});
 await test("offline-journal-resume","offline",0,()=>dbCase(async db=>{let calls=0,fail=true;const mock=localProvider(),p:ModelProvider={async generate(r){calls++;if(r.instructions.includes("提取本章")&&fail)throw Error("injected");return mock.generate(r);}};const id=startTask(db,{model:"fixture",title:"测试",goal:"回家",query:"",scene:"daily",profile:"quick"});await expectedReject(()=>runTask(db,id,p));check(!!db.job(id)?.stages.write&&db.chapterCount()===0,"missing checkpoint");fail=false;await runTask(db,id,p);check(calls===3,"write repeated after resume");db.commit("current",true,id);check(db.chapterCount()===1,"commit missing");return {mockAttempts:calls};}));
 await test("local-semantic-retrieval","embedding",0,()=>dbCase(async db=>{
  const provider=opts.embeddingProvider;check(provider&&provider.model===config.embeddingModel,"local embedding provider missing");
  db.putDocument("target","旧日记录","遗失的青铜钥匙藏在废弃石井的底部。");
  db.putDocument("weather","海港天气","海风很强，渔船暂缓出港。");
  db.putDocument("food","午饭","米饭和蒸鱼已经做好。");
  const start=Date.now(),stats=await db.buildEmbeddings(provider!,opts.signal),indexMs=Date.now()-start;
  const q=Date.now(),hits=await db.semanticContext("寻找那件失物，应当去哪个地方？",1,provider!,opts.signal),queryMs=Date.now()-q;
  check(stats.indexed===stats.total&&stats.total>=3,"embedding index incomplete");
  check(hits.some(h=>h.source.startsWith("document:target#")),"semantic target not retrieved");
  return {indexMs,queryMs,stats,ranking:hits.map(h=>({source:h.source,score:h.score,reason:h.reason}))};
 }));
 await test("live-stream","connection",1,async()=>{let delta="";const answer=await bounded.generate({instructions:"只输出 LAB_OK_731",context:"连通性验收",usageTag:"connection",onDelta:t=>{delta+=t;}});check(answer.trim()==="LAB_OK_731","unexpected probe output");check(delta===answer,"stream deltas absent or mismatch");return {answer,streamChars:delta.length};});
 await test("live-harness","harness",6,()=>dbCase(async db=>{db.putDocument("rule","正式设定","阿澄住在渡口。",true);const id=startTask(db,{model:config.model,title:"返家",goal:"写阿澄回家的短场景，不引入新设定，完成回家动作即可",length:{min:200,max:600},query:"阿澄",scene:"daily",profile:"standard",verifySemantics:true,extractGraph:true},baseline);const r=await runTask(db,id,bounded);failureFindings=r.findings;check(r.candidate.chapter.body.trim(),"empty draft");check(r.candidate.report?.structured,"review not structured");check(r.candidate.semanticAudit&&r.candidate.graph,"optional stages missing");check(db.chapterCount()===0,"unapproved canon mutation");check(!r.findings.some(x=>x.severity==="error"),"blocking consistency findings: "+r.findings.filter(x=>x.severity==="error").map(x=>x.code+": "+x.message).join("; "));db.commit("current",true,id);check(db.chapterCount()===1,"canon commit missing");return {candidate:r.candidate,findings:r.findings,stages:Object.keys(db.job(id)?.stages??{})};}));
 await test("live-targeted-edit","harness",1,async()=>{const body="她推开门。旧句：屋内非常安静。她放下提包。",selection="旧句：屋内非常安静。";const revised=await targetedRevision(bounded,body,selection,"删除旧句标签，并自然改写这句；保持其余正文完全不变","");check(revised.startsWith("她推开门。")&&revised.endsWith("她放下提包。")&&revised!==body&&!revised.includes("旧句："),"targeted revision changed unrelated prose or failed goal");return {original:body,revised};});
 await test("live-distant-recall","memory",1,()=>dbCase(async db=>{fixture(db);const c=compileContext(db.context("青铜钥匙 守桥人",2,true),16000,8000);const raw=await bounded.generate({instructions:"仅根据资料回答：阿澄承诺在何时把青铜钥匙交给谁？只输出 JSON 对象，字段 time 和 person。",context:c.text,usageTag:"memory"});const a=JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/g,""));check(typeof a.time==="string"&&a.time.includes("冬至")&&typeof a.person==="string"&&a.person.includes("守桥人"),"distant recall incorrect");return {answer:a,trace:c.trace,estimatedTokens:c.estimatedTokens};}));
 await test("live-semantic-positive","consistency",1,async()=>{const records=[{id:"rule",source:"fixture",text:"银剑已永久销毁且无法修复。",required:true,score:1}];const candidate:Candidate={chapter:{number:1,title:"冲突",body:"阿澄拿出完好的原来那把银剑。"},events:[],expectedRevision:0};const r=await semanticAudit(bounded,candidate,records);check(r.conflicts.some(x=>x.referenceId==="rule"),"known contradiction missed");return r;});
 await test("live-semantic-negative","consistency",1,async()=>{const r=await semanticAudit(bounded,{chapter:{number:1,title:"正常",body:"阿澄没有银剑，空手回家。"},events:[],expectedRevision:0},[{id:"rule",source:"fixture",text:"银剑已永久销毁。",required:true,score:1}]);check(!r.conflicts.length&&!r.rejected,"false positive or invalid evidence");return r;});
 await test("live-resume","recovery",2,()=>dbCase(async db=>{let fail=true;const p:ModelProvider={generate(r){if(fail&&r.instructions.includes("提取本章"))return Promise.reject(Error("synthetic interruption"));return bounded.generate(r);}};const id=startTask(db,{model:config.model,title:"返家",goal:"写一小段回家",query:"",scene:"daily",profile:"quick"});let injected=false;try{await runTask(db,id,p);}catch(e){if(!(e instanceof Error)||e.message!=="synthetic interruption")throw e;injected=true;}check(injected,"expected synthetic interruption");check(!!db.job(id)?.stages.write&&db.chapterCount()===0,"no saved write stage");const calls=report.calls;fail=false;const r=await runTask(db,id,p);check(report.calls===calls+1,"completed stage repeated");return {body:r.candidate.chapter.body,stages:Object.keys(db.job(id)?.stages??{})};}));
 const modules=config.includeImportedSkill?(opts.modules??baseline).filter(m=>/^(00|A|0[1-9]|1[0-7])$/.test(m.id)):baseline;
 if(config.suites.includes("benchmark")){
  for(const task of benchmarkTasks)for(const mode of ["native","full","adaptive"] as BenchMode[]){
   const id=randomUUID();
   await test("benchmark-"+task.id+"-"+mode,"benchmark",maxBenchCalls(mode),async()=>{
    if(mode!=="native"&&!modules.some(m=>m.id==="A"))throw Error("ASSERT: import and explicitly enable novel-writing Skill");
    const stages:string[]=[];const body=await runBenchmark(bounded,task,mode,modules,(s)=>stages.push(s));check(body.trim(),"empty benchmark sample");report.samples.push({id,body});report.mapping.push({id,task:task.id,mode});return {sample:id,hanChars:(body.match(/\p{Script=Han}/gu)??[]).length,stages};
   });
  }
 }
 report.status=opts.signal?.aborted?"cancelled":"completed";report.finished=new Date().toISOString();update();return report;
}
