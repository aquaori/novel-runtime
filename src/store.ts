import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { projectNarrative, eventKey, type NarrativeEvent } from "./narrative.js";
import type { ContextRecord } from "./context.js";
import {rankRecords,expandQuery,validateEntities,indexTerms,queryTerms,scoreExpandedChunk,splitText,type EntityLink} from "./retrieval.js";
import {checkConstraints,validateConstraints,type Constraint} from "./constraints.js";
import {parseVolumes,type Volume} from "./library.js";
import {cosine,unitVector,type EmbeddingProvider} from "./semantic.js";
import {parseKnowledgeMeta,knowledgeAvailable,knowledgeLabel,type KnowledgeMeta} from "./knowledge.js";
import {parsePlan,planImpact,type PlanNode} from "./planner.js";
import {parseChange,type Proposal} from "./proposals.js";
import {parseStoryGraph,auditStoryGraph,emptyGraph,type StoryGraph} from "./story-graph.js";
import {digestChapters,parseMemory,type MemorySummary} from "./memory.js";
import {parseProjectConfig} from "./project-config.js";

export interface WorkingCopy {number:number;title:string;body:string;revision:number;updatedAt:number;}
export interface Chapter { number: number; title: string; body: string; }
export interface Candidate { chapter: Chapter; events: NarrativeEvent[]; expectedRevision: number; review?:string; included?:string[]; trace?:import("./context.js").CompiledContext["trace"]; estimatedTokens?:number; report?:import("./review.js").ReviewReport; graph?:StoryGraph; semanticAudit?:import("./semantic-audit.js").SemanticAudit; length?:import("./task-length.js").TaskLength; }
export class NovelStore {
  private readonly db: DatabaseSync;
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS meta (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL);
      INSERT OR IGNORE INTO meta VALUES(1,0);
      CREATE TABLE IF NOT EXISTS chapters (number INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, digest TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, chapter INTEGER NOT NULL REFERENCES chapters(number), payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, required INTEGER NOT NULL);
      CREATE VIRTUAL TABLE IF NOT EXISTS search USING fts5(id UNINDEXED, text, tokenize='trigram');
      CREATE TABLE IF NOT EXISTS drafts (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, input TEXT NOT NULL, status TEXT NOT NULL, stages TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY,value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS latest_events (entity TEXT NOT NULL, field TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(entity,field));
      CREATE INDEX IF NOT EXISTS events_chapter ON events(chapter);
      CREATE TABLE IF NOT EXISTS draft_versions (id INTEGER PRIMARY KEY, chapter INTEGER NOT NULL, payload TEXT NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS model_usage (id INTEGER PRIMARY KEY, job TEXT, stage TEXT, model TEXT, input INTEGER, output INTEGER, total INTEGER, at INTEGER);
      CREATE TABLE IF NOT EXISTS chunks (id INTEGER PRIMARY KEY, parent TEXT NOT NULL, start INTEGER NOT NULL, end INTEGER NOT NULL, text TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS chunks_parent ON chunks(parent);
      CREATE VIRTUAL TABLE IF NOT EXISTS chunk_search USING fts5(terms);
      CREATE TABLE IF NOT EXISTS plan_versions (id INTEGER PRIMARY KEY, payload TEXT NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS revision_batches (id INTEGER PRIMARY KEY, payload TEXT NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS canon_versions (id INTEGER PRIMARY KEY, chapter INTEGER NOT NULL, payload TEXT NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS copilot_messages (id INTEGER PRIMARY KEY, role TEXT NOT NULL, content TEXT NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS proposals (id TEXT PRIMARY KEY, payload TEXT NOT NULL, status TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS embeddings (chunk INTEGER NOT NULL REFERENCES chunks(id) ON DELETE CASCADE, model TEXT NOT NULL, vector TEXT NOT NULL, PRIMARY KEY(chunk,model));
    `);
    const columns=new Set(this.db.prepare("PRAGMA table_info(documents)").all().map(c=>String(c.name)));
    if(!columns.has("status"))this.db.exec("ALTER TABLE documents ADD COLUMN status TEXT NOT NULL DEFAULT 'canonical'");
    if(!columns.has("category"))this.db.exec("ALTER TABLE documents ADD COLUMN category TEXT NOT NULL DEFAULT 'notes'");
    if(!columns.has("effective_chapter"))this.db.exec("ALTER TABLE documents ADD COLUMN effective_chapter INTEGER NOT NULL DEFAULT 0");
    if(this.getSetting("latest-events-v1")!=="ready"){
      this.db.exec("BEGIN IMMEDIATE");try{this.db.exec("DELETE FROM latest_events");for(const e of this.events())this.projectEvent(e);this.setSetting("latest-events-v1","ready");this.db.exec("COMMIT");}catch(e){this.db.exec("ROLLBACK");this.db.close();throw e;}
    }
    if(this.getSetting("chunk-index-v1")!=="ready"){
      this.db.exec("BEGIN IMMEDIATE");try{
        this.db.exec("DELETE FROM chunk_search; DELETE FROM chunks");
        for(const d of this.documents())this.indexChunks(d.id,d.title+"\n"+d.body);
        for(const c of this.chapters())this.indexChunks("chapter:"+c.number,c.title+"\n"+c.body);
        this.setSetting("chunk-index-v1","ready");this.db.exec("COMMIT");
      }catch(e){this.db.exec("ROLLBACK");this.db.close();throw e;}
    }
  }
  close(){this.db.close();}
  // Logical branch archive: fixed schema, no SQL or credentials from the file.
  archiveRows(){
    const tables={chapters:"number",documents:"id",events:"chapter,rowid",drafts:"id",jobs:"id",draft_versions:"id",model_usage:"id",plan_versions:"id",canon_versions:"id",revision_batches:"id",copilot_messages:"id",proposals:"id"} as const;
    const rows:Record<string,unknown[]>={};for(const [table,order] of Object.entries(tables))rows[table]=this.db.prepare("SELECT * FROM "+table+" ORDER BY "+order).all();
    const keys=["project-config","entities","constraints","volumes","outline-v1","story-graph","memory-v1","history-review","working-copy","current-job","skill-modules","copilot-trace","copilot-writing-task","forked-at","forked-from"];
    rows.settings=keys.flatMap(key=>{const value=this.getSetting(key);return value===undefined?[]:[{key,value}];});
    return {format:"novel-runtime/archive-v1",revision:this.revision(),rows};
  }
  restoreArchive(raw:unknown){
    if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Invalid archive");
    const a=raw as {format?:unknown;revision?:unknown;rows?:Record<string,unknown>};
    if(a.format!=="novel-runtime/archive-v1"||typeof a.revision!=="number"||!Number.isSafeInteger(a.revision)||a.revision<0||!a.rows||typeof a.rows!=="object")throw Error("Invalid archive header");
    const columns={chapters:["number","title","body","digest"],documents:["id","title","body","required","status","category","effective_chapter"],events:["id","chapter","payload"],drafts:["id","payload"],jobs:["id","input","status","stages"],draft_versions:["id","chapter","payload","created"],model_usage:["id","job","stage","model","input","output","total","at"],plan_versions:["id","payload","created"],canon_versions:["id","chapter","payload","created"],revision_batches:["id","payload","created"],copilot_messages:["id","role","content","created"],proposals:["id","payload","status"],settings:["key","value"]};
    const keys=new Set(["project-config","entities","constraints","volumes","outline-v1","story-graph","memory-v1","history-review","working-copy","current-job","skill-modules","copilot-trace","copilot-writing-task","forked-at","forked-from"]);
    if(Object.keys(a.rows).some(k=>!Object.hasOwn(columns,k)))throw Error("Unknown archive table");
    this.db.exec("BEGIN IMMEDIATE");
    try{
      if(this.revision()!==0||this.chapterCount()||this.documents().length||this.db.prepare("SELECT id FROM jobs LIMIT 1").get()||this.db.prepare("SELECT id FROM drafts LIMIT 1").get())throw Error("Restore requires empty branch");
      for(const [table,fields] of Object.entries(columns)){
        const rows=a.rows[table]??(table==="revision_batches"?[]:undefined);if(!Array.isArray(rows)||rows.length>1000000)throw Error("Invalid archive table "+table);
        const insert=this.db.prepare("INSERT INTO "+table+"("+fields.join(",")+") VALUES("+fields.map(()=>"?").join(",")+")");
        for(const item of rows){
          if(!item||typeof item!=="object"||Array.isArray(item)||Object.keys(item).length!==fields.length||fields.some(k=>!Object.hasOwn(item,k)))throw Error("Invalid archive row "+table);
          const r=item as Record<string,unknown>;
          if(table==="settings"&&!keys.has(String(r.key)))throw Error("Forbidden archive setting");
          const vals=fields.map(k=>{const v=r[k];if(v===null&&table==="model_usage"&&k==="job")return null;if(typeof v==="string"&&v.length<=30000000)return v;if(typeof v==="number"&&Number.isSafeInteger(v))return v;throw Error("Invalid archive field "+k);});
          if(table==="jobs"&&!["pending","running","failed","awaiting_approval","committed","discarded"].includes(String(r.status)))throw Error("Invalid archived job status");
          if(table==="copilot_messages"&&!["user","assistant"].includes(String(r.role)))throw Error("Invalid archived message role");
          if(table==="proposals"&&!["pending","accepted","rejected"].includes(String(r.status)))throw Error("Invalid archived proposal status");
          for(const k of ["payload","input","stages"])if(fields.includes(k))JSON.parse(String(r[k]));
          insert.run(...vals);
        }
      }
      const chapters=this.chapters();
      for(const [i,c] of chapters.entries())if(c.number!==i+1||!c.title.trim()||c.title.length>500||!c.body.trim()||c.body.length>1000000)throw Error("Invalid archive chapter");
      const events=this.events();
      for(const e of events)if(e.status!=="canonical"||e.source.chapterId!==String(e.chapter)||!chapters[e.chapter-1]?.body.includes(e.source.quote))throw Error("Invalid archive evidence");
      projectNarrative(events);
      this.constraints();this.entities();this.volumes();this.plan();this.summaries();const config=this.getSetting("project-config");if(config)parseProjectConfig(JSON.parse(config));
      const review=this.pendingHistoryReview();if(!Array.isArray(review)||review.some(n=>!Number.isSafeInteger(n)||n<1||n>chapters.length))throw Error("Invalid archived review queue");
      if(auditStoryGraph(this.storyGraph(),n=>chapters[n-1]?.body,chapters.length).some(i=>i.severity==="error"))throw Error("Invalid archive story graph");
      const current=this.getSetting("current-job");if(current&&!this.job(current))throw Error("Missing archived job");
      for(const row of this.db.prepare("SELECT id,chapter,payload FROM events").all()){const e=JSON.parse(String(row.payload));if(e.id!==row.id||e.chapter!==row.chapter)throw Error("Archive event row mismatch");}
      const modules=this.getSetting("skill-modules");if(modules){const parsed=JSON.parse(modules);if(!Array.isArray(parsed)||parsed.length>100||parsed.some(m=>!m||typeof m.id!=="string"||typeof m.text!=="string"||m.text.length>512000||!Array.isArray(m.stages)||!Array.isArray(m.scenes)||!Number.isFinite(m.priority)))throw Error("Invalid archived Skill modules");}
      const w=this.workingCopy();if(w&&(w.number!==chapters.length+1||typeof w.body!=="string"||typeof w.title!=="string"))throw Error("Invalid archived working copy");
      const d=this.loadDraft("current");if(d&&(d.chapter.number!==chapters.length+1||!Array.isArray(d.events)||typeof d.chapter.body!=="string"))throw Error("Invalid archived draft");
      for(const doc of this.documents()){if(!doc.id||/^(chapter:|state:|runtime-|chunk:)/.test(doc.id)||!doc.body.trim())throw Error("Invalid archive document");this.index(doc.id,doc.title+"\n"+doc.body);}
      for(const c of chapters)this.index("chapter:"+c.number,c.title+"\n"+c.body);
      for(const e of events)this.projectEvent(e);
      this.db.prepare("UPDATE meta SET revision=? WHERE id=1").run(a.revision);
      this.db.exec("COMMIT");
    }catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  chapterList(){return this.db.prepare("SELECT number,title,length(body) AS chars FROM chapters ORDER BY number").all().map(r=>({number:Number(r.number),title:String(r.title),chars:Number(r.chars)}));}
  chapter(number:number):Chapter|undefined{const r=this.db.prepare("SELECT number,title,body FROM chapters WHERE number=?").get(number);return r?{number:Number(r.number),title:String(r.title),body:String(r.body)}:undefined;}
  private documentMeta(r:Record<string,unknown>):KnowledgeMeta{return parseKnowledgeMeta({status:r.status,category:r.category,effectiveChapter:Number(r.effective_chapter)});}
  documentList(){return this.db.prepare("SELECT id,title,required,status,category,effective_chapter,length(body) AS chars FROM documents ORDER BY id").all().map(r=>({id:String(r.id),title:String(r.title),required:Boolean(r.required),chars:Number(r.chars),...this.documentMeta(r)}));}
  document(id:string){const r=this.db.prepare("SELECT * FROM documents WHERE id=?").get(id);return r?{id:String(r.id),title:String(r.title),body:String(r.body),required:Boolean(r.required),...this.documentMeta(r)}:undefined;}
  chapterRange(start:number,end:number):Chapter[]{
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<1||end<start||end-start>49||end>this.chapterCount())throw Error("Select a valid range of up to 50 confirmed chapters");
    return this.db.prepare("SELECT number,title,body FROM chapters WHERE number BETWEEN ? AND ? ORDER BY number").all(start,end).map(r=>({number:Number(r.number),title:String(r.title),body:String(r.body)}));
  }
  summaries():MemorySummary[]{const raw=this.getSetting("memory-v1");return raw?parseMemory(JSON.parse(raw)):[];}
  summaryStatus(){return this.summaries().map(s=>({...s,valid:s.end<=this.chapterCount()&&digestChapters(this.chapterRange(s.start,s.end))===s.digest}));}
  saveSummary(input:{id:string;start:number;end:number;text:string},expectedRevision:number,approved:boolean){
    if(approved!==true)throw Error("Author approval required");
    this.db.exec("BEGIN IMMEDIATE");
    try{
      if(this.revision()!==expectedRevision)throw Error("Stale memory proposal");
      const item={...input,digest:digestChapters(this.chapterRange(input.start,input.end))};
      const next=parseMemory([...this.summaries().filter(s=>s.id!==item.id),item]);
      this.setSetting("memory-v1",JSON.stringify(next));this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");return item;
    }catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  deleteSummary(id:string,expectedRevision:number,approved:boolean){
    if(approved!==true||expectedRevision!==this.revision())throw Error("Confirm current memory deletion");
    const next=this.summaries().filter(s=>s.id!==id);
    if(next.length===this.summaries().length)throw Error("Unknown summary");
    this.db.exec("BEGIN IMMEDIATE");try{this.setSetting("memory-v1",JSON.stringify(next));this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");}catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  validateCandidateGraph(candidate:Candidate){
    if(!candidate.graph)return [];
    const graph=parseStoryGraph(candidate.graph),existing=this.storyGraph();
    // Model-generated increment may never remove or alter confirmed annotations.
    for(const key of ["places","routes","points","revelations","foreshadows","knowledgeUses"] as const){
      const prior=existing[key]??[],next=graph[key]??[];
      if(JSON.stringify(next.slice(0,prior.length))!==JSON.stringify(prior))throw Error("Draft graph altered confirmed annotations");
    }
    if(graph.points.slice(existing.points.length).some(p=>p.chapter!==candidate.chapter.number))throw Error("Draft graph contains events outside current chapter");
    const issues=auditStoryGraph(graph,n=>n===candidate.chapter.number?candidate.chapter.body:this.chapter(n)?.body,candidate.chapter.number);
    if(issues.some(i=>i.severity==="error"))throw Error(issues.filter(i=>i.severity==="error").map(i=>i.message).join("; "));
    return issues;
  }
  storyGraph():StoryGraph{const raw=this.getSetting("story-graph");return raw?parseStoryGraph(JSON.parse(raw)):emptyGraph;}
  setStoryGraph(raw:unknown,expectedRevision:number,approved:boolean){
    if(!approved)throw Error("Author approval required");
    const graph=parseStoryGraph(raw);
    this.db.exec("BEGIN IMMEDIATE");
    try{if(this.revision()!==expectedRevision)throw Error("Stale story graph");
     const issues=auditStoryGraph(graph,n=>this.chapter(n)?.body,this.chapterCount());
     if(issues.some(x=>x.severity==="error"))throw Error(issues.filter(x=>x.severity==="error").map(x=>x.message).join("; "));
     this.setSetting("story-graph",JSON.stringify(graph));this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");return issues;
    }catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  plan():PlanNode[]{const raw=this.getSetting("outline-v1");return raw?parsePlan(JSON.parse(raw)):[];}
  planVersions(){return this.db.prepare("SELECT id,payload,created FROM plan_versions ORDER BY id DESC LIMIT 50").all().map(r=>({id:Number(r.id),nodes:JSON.parse(String(r.payload)) as PlanNode[],created:Number(r.created)}));}
  setPlan(raw:unknown,expectedRevision:number,approved:boolean){
    if(!approved)throw Error("Author approval required");
    const nodes=parsePlan(raw);
    this.db.exec("BEGIN IMMEDIATE");
    try{
      if(this.revision()!==expectedRevision)throw Error("Stale outline proposal");
      const before=this.plan(),impact=planImpact(before,nodes,this.chapterCount());
      this.db.prepare("INSERT INTO plan_versions(payload,created) VALUES(?,?)").run(JSON.stringify(before),Date.now());
      this.setSetting("outline-v1",JSON.stringify(nodes));this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");return impact;
    }catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  copilotMessages(){return this.db.prepare("SELECT id,role,content,created FROM copilot_messages ORDER BY id DESC LIMIT 100").all().reverse().map(r=>({id:Number(r.id),role:String(r.role),content:String(r.content),created:Number(r.created)}));}
  appendCopilot(role:"user"|"assistant",content:string){if(!content.trim()||content.length>100000)throw Error("Invalid message");this.db.prepare("INSERT INTO copilot_messages(role,content,created) VALUES(?,?,?)").run(role,content,Date.now());}
  saveProposal(id:string,payload:unknown){this.db.prepare("INSERT INTO proposals VALUES(?,?,?)").run(id,JSON.stringify(payload),"pending");}
  proposal(id:string){const row=this.db.prepare("SELECT payload,status FROM proposals WHERE id=?").get(id);return row?{payload:JSON.parse(String(row.payload)),status:String(row.status)}:undefined;}
  setProposalStatus(id:string,status:"accepted"|"rejected"){const r=this.db.prepare("UPDATE proposals SET status=? WHERE id=? AND status='pending'").run(status,id);if(!r.changes)throw Error("Proposal not pending");}
  applyProposal(id:string,approved:boolean){
    if(approved!==true)throw Error("Author approval required");
    this.db.exec("BEGIN IMMEDIATE");
    try{
      const row=this.proposal(id);if(!row||row.status!=="pending")throw Error("Unknown pending proposal");
      const proposal=row.payload as Proposal;if(proposal.id!==id||proposal.revision!==this.revision())throw Error("Stale proposal");
      const change=parseChange(proposal.change);
      for(const item of change.kind==="batch"?change.changes:[change]){
      if(item.kind==="outline"){
        this.db.prepare("INSERT INTO plan_versions(payload,created) VALUES(?,?)").run(JSON.stringify(this.plan()),Date.now());
        this.setSetting("outline-v1",JSON.stringify(item.nodes));
      }else if(item.kind==="entities")this.setSetting("entities",JSON.stringify(item.entities));
      else if(item.kind==="constraints")this.setSetting("constraints",JSON.stringify(item.constraints));
      else if(item.kind==="storyGraph"){const issues=auditStoryGraph(item.graph,n=>this.chapter(n)?.body,this.chapterCount());if(issues.some(i=>i.severity==="error"))throw Error("Invalid proposed story graph: "+issues.filter(i=>i.severity==="error").map(i=>i.message).join("; "));this.setSetting("story-graph",JSON.stringify(item.graph));}
      else if(item.kind==="writingTask")this.setSetting("copilot-writing-task",JSON.stringify(item));
      else for(const d of item.documents){
        this.db.prepare("INSERT INTO documents(id,title,body,required,status,category,effective_chapter) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,body=excluded.body,required=excluded.required,status=excluded.status,category=excluded.category,effective_chapter=excluded.effective_chapter").run(d.id,d.title,d.body,Number(d.required),d.status,d.category,d.effectiveChapter);
        this.index(d.id,d.title+"\n"+d.body);
      }
      }
      this.setProposalStatus(id,"accepted");this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");
    }catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  pendingProposals(){return this.db.prepare("SELECT id,payload FROM proposals WHERE status='pending' ORDER BY rowid DESC LIMIT 100").all().map(r=>({id:String(r.id),payload:JSON.parse(String(r.payload))}));}
  chapterCount(){return Number(this.db.prepare("SELECT COUNT(*) AS n FROM chapters").get()!.n);}
  volumes():Volume[]{const s=this.getSetting("volumes");return s?parseVolumes(JSON.parse(s)):[];}
  setVolumes(raw:unknown){const v=parseVolumes(raw);this.db.exec("BEGIN IMMEDIATE");try{this.setSetting("volumes",JSON.stringify(v));this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");}catch(e){this.db.exec("ROLLBACK");throw e;}}
  workingCopy():WorkingCopy|undefined{const s=this.getSetting("working-copy");return s?JSON.parse(s):undefined;}
  saveWorkingCopy(title:string,body:string,number:number){
   if(number!==this.chapterCount()+1||typeof title!=="string"||title.length>500||typeof body!=="string"||body.length>1000000)throw Error("Stale working copy");
   const candidate=this.loadDraft("current");if(candidate?.chapter.number===number&&candidate.chapter.title===title&&candidate.chapter.body===body){this.clearWorkingCopy();return;}
   this.setSetting("working-copy",JSON.stringify({number,title,body,revision:this.revision(),updatedAt:Date.now()}));
  }
  clearWorkingCopy(){this.db.prepare("DELETE FROM settings WHERE key='working-copy'").run();}
  versions(chapter:number){return this.db.prepare("SELECT id,payload,created FROM draft_versions WHERE chapter=? ORDER BY id DESC LIMIT 50").all(chapter).map(r=>({id:Number(r.id),candidate:JSON.parse(String(r.payload)) as Candidate,created:Number(r.created)}));}
  recordUsage(job:string|undefined,stage:string,model:string,u:{inputTokens:number;outputTokens:number;totalTokens:number}){
   this.db.prepare("INSERT INTO model_usage(job,stage,model,input,output,total,at) VALUES(?,?,?,?,?,?,?)").run(job??null,stage,model,u.inputTokens,u.outputTokens,u.totalTokens,Date.now());
  }
  usage(job?:string){return this.db.prepare("SELECT stage,model,SUM(input) AS input,SUM(output) AS output,SUM(total) AS total,COUNT(*) AS calls FROM model_usage WHERE (? IS NULL OR job=?) GROUP BY stage,model").all(job??null,job??null);}
  importChapters(items:{title:string;body:string}[],approved:boolean){
   if(this.pendingHistoryReview().length)throw Error("Review affected historical chapters before importing");
   if(!approved||!Array.isArray(items)||!items.length||items.length>1000)throw Error("Confirm chapter import");
   const active=this.getSetting("current-job"),job=active?this.job(active):undefined;
   if(this.loadDraft("current")||this.workingCopy()?.body||job&&["pending","running","failed","awaiting_approval"].includes(job.status))throw Error("Finish or discard current draft before import");
   this.db.exec("BEGIN IMMEDIATE");
   try{
    let number=this.chapterCount();
    for(const c of items){
     if(typeof c.title!=="string"||!c.title.trim()||c.title.length>500||typeof c.body!=="string"||!c.body.trim()||c.body.length>1000000)throw Error("Invalid imported chapter");
     number++;this.db.prepare("INSERT INTO chapters VALUES(?,?,?,?)").run(number,c.title,c.body,createHash("sha256").update(c.body).digest("hex"));this.index("chapter:"+number,c.title+"\n"+c.body);
    }
    this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");
   }catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  canRemoveLastChapter(number:number,revision:number):string|null{
    if(revision!==this.revision())return "工程已更新，请刷新后重试";
    if(!Number.isSafeInteger(number)||number<1||number!==this.chapterCount()||!this.chapter(number))return "只能安全回退末尾正式章节，历史中间章节必须使用跨章修订";
    const active=this.getSetting("current-job"),job=active?this.job(active):undefined;
    if(this.loadDraft("current")||this.workingCopy()?.body||job&&["pending","running","failed","awaiting_approval"].includes(job.status))return "请先处理当前草稿或创作任务";
    if(this.pendingProposals().length)return "请先审批或拒绝待处理提案";
    if(this.storyGraph().points.some(p=>p.chapter===number))return "该章含叙事图谱证据，请先在图谱中处理关联";
    if(this.revisionBatches().some(b=>b.chapters.includes(number)))return "该章存在原子修订记录，请使用历史修订或分支恢复";
    return null;
  }
  removeLastChapter(number:number,revision:number,approved:boolean){
    if(approved!==true)throw Error("Author approval required");
    this.db.exec("BEGIN IMMEDIATE");
    try{
      const reason=this.canRemoveLastChapter(number,revision);if(reason)throw Error(reason);
      this.db.prepare("DELETE FROM events WHERE chapter=?").run(number);
      this.db.prepare("DELETE FROM chapters WHERE number=?").run(number);
      this.db.prepare("DELETE FROM search WHERE id=?").run("chapter:"+number);
      this.deleteChunks("chapter:"+number);
      this.db.prepare("DELETE FROM canon_versions WHERE chapter>=?").run(number);
      this.db.prepare("DELETE FROM draft_versions WHERE chapter>=?").run(number);
      this.clearWorkingCopy();
      this.db.prepare("DELETE FROM settings WHERE key='current-job'").run();
      this.db.exec("DELETE FROM latest_events");for(const event of this.events())this.projectEvent(event);
      this.setSetting("history-review",JSON.stringify(this.pendingHistoryReview().filter(n=>n<number)));
      this.setSetting("memory-v1",JSON.stringify(this.summaries().filter(x=>x.end<number)));
      this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");
    }catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  getSetting(key:string):string|undefined{const r=this.db.prepare("SELECT value FROM settings WHERE key=?").get(key);return r?String(r.value):undefined;}
  setSetting(key:string,value:string){this.db.prepare("INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(key,value);}
  beginJob(id:string,input:unknown,activate=false){
    this.db.exec("BEGIN IMMEDIATE");try{this.db.prepare("INSERT INTO jobs VALUES(?,?,?,?)").run(id,JSON.stringify(input),"pending","{}");if(activate)this.setSetting("current-job",id);this.db.exec("COMMIT");}catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  job(id:string):{id:string;input:unknown;status:string;stages:Record<string,unknown>}|undefined{
    const r=this.db.prepare("SELECT * FROM jobs WHERE id=?").get(id);
    return r?{id:String(r.id),input:JSON.parse(String(r.input)),status:String(r.status),stages:JSON.parse(String(r.stages))}:undefined;
  }
  setJobStatus(id:string,status:string){this.db.prepare("UPDATE jobs SET status=? WHERE id=?").run(status,id);}
  stage(id:string,name:string,result:unknown){
    const job=this.job(id);if(!job)throw new Error("Unknown task");
    if(Object.hasOwn(job.stages,name))throw new Error("Stage already persisted");
    job.stages[name]=result;
    this.db.prepare("UPDATE jobs SET stages=? WHERE id=?").run(JSON.stringify(job.stages),id);
  }
  documents(){return this.db.prepare("SELECT * FROM documents ORDER BY id").all().map(d=>({id:String(d.id),title:String(d.title),body:String(d.body),required:Boolean(d.required),...this.documentMeta(d)}));}
  deleteDocument(id:string){
    this.db.exec("BEGIN IMMEDIATE");
    try{
      const result=this.db.prepare("DELETE FROM documents WHERE id=?").run(id);
      if(!result.changes)throw new Error("Unknown document");
      this.db.prepare("DELETE FROM search WHERE id=?").run(id);this.deleteChunks(id);
      this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");
    }catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  historicalContext(number:number):ContextRecord[]{
    if(!Number.isSafeInteger(number)||number<1||number>this.chapterCount())throw Error("Unknown historical chapter");
    const records:ContextRecord[]=[];
    for(const d of this.documents())if(d.status==="canonical"&&knowledgeAvailable(d,number-1)&&d.required)records.push({id:d.id,source:"document:"+d.id,text:d.title+"\n"+d.body,required:true,score:100,layer:"rules"});
    for(let n=Math.max(1,number-2);n<number;n++){const c=this.chapter(n)!;records.push({id:"chapter:"+n,source:"chapter:"+n,text:c.title+"\n"+c.body,required:true,score:50,layer:"recent"});}
    const latest=new Map<string,NarrativeEvent>();for(const e of this.events())if(e.chapter<number)latest.set(JSON.stringify([e.entityId,eventKey(e)]),e);
    for(const e of latest.values())records.push({id:"state:"+e.id,source:"chapter:"+e.chapter,text:JSON.stringify(e),required:false,score:20,layer:"state"});
    return records;
  }
  pendingHistoryReview():number[]{const raw=this.getSetting("history-review");return raw?JSON.parse(raw):[];}
  canonVersions(number:number){return this.db.prepare("SELECT id,payload,created FROM canon_versions WHERE chapter=? ORDER BY id DESC LIMIT 30").all(number).map(r=>({id:Number(r.id),candidate:JSON.parse(String(r.payload)) as Candidate,created:Number(r.created)}));}
  historicalImpact(candidate:Candidate){
    const result=this.batchImpact([candidate],candidate.expectedRevision);
    return {chapter:candidate.chapter.number,affected:result.affected,review:result.review,proposed:result.events.filter(e=>e.chapter===candidate.chapter.number)};
  }
  batchImpact(candidates:Candidate[],revision:number,graphInput?:unknown){
    if(revision!==this.revision()||!Array.isArray(candidates)||!candidates.length||candidates.length>50)throw Error("Invalid or stale historical revision");
    const changes=new Map<number,Candidate>(),previous=this.events(),keys=new Set<string>(),proposed:NarrativeEvent[]=[];
    for(const c of candidates){
      const n=c?.chapter?.number,old=this.chapter(n);
      if(!old||c.expectedRevision!==revision||changes.has(n)||typeof c.chapter.title!=="string"||!c.chapter.title.trim()||c.chapter.title.length>500||typeof c.chapter.body!=="string"||!c.chapter.body.trim()||c.chapter.body.length>1000000||!Array.isArray(c.events)||c.events.length>100)throw Error("Invalid or stale historical revision");
      changes.set(n,c);
      for(const e of c.events){
        if(e.status!=="draft"||e.chapter!==n||e.source?.chapterId!==String(n)||!e.source.quote||!c.chapter.body.includes(e.source.quote))throw Error("Unverified historical evidence");
        proposed.push({...e,status:"canonical"});keys.add(JSON.stringify([e.entityId,eventKey(e)]));
      }
    }
    for(const e of previous)if(changes.has(e.chapter))keys.add(JSON.stringify([e.entityId,eventKey(e)]));
    const first=Math.min(...changes.keys()),events=[...previous.filter(e=>!changes.has(e.chapter)),...proposed].sort((a,b)=>a.chapter-b.chapter);
    projectNarrative(events);
    const before=events.filter(e=>e.chapter<first),violations=checkConstraints(before,events.filter(e=>e.chapter>=first),this.constraints());
    if(violations.length)throw Error(violations.map(v=>v.message).join("; "));
    const graph=graphInput===undefined?this.storyGraph():parseStoryGraph(graphInput);
    const issues=auditStoryGraph(graph,n=>changes.get(n)?.chapter.body??this.chapter(n)?.body,this.chapterCount());
    if(issues.some(x=>x.severity==="error"))throw Error("Update affected graph annotations: "+issues.filter(x=>x.severity==="error").map(x=>x.message).join("; "));
    const affected=[...new Set(previous.filter(e=>e.chapter>first&&!changes.has(e.chapter)&&keys.has(JSON.stringify([e.entityId,eventKey(e)]))).map(e=>e.chapter))];
    const review=Array.from({length:this.chapterCount()-first},(_,i)=>first+i+1).filter(n=>!changes.has(n));
    return {chapters:[...changes.keys()].sort((a,b)=>a-b),affected,review,events,graph,issues};
  }
  reviseBatch(candidates:Candidate[],revision:number,approved:boolean,graphInput?:unknown,reviewOnlyOnStateChange=false){
    if(approved!==true)throw Error("Author approval required");
    this.db.exec("BEGIN IMMEDIATE");
    try{
      const impact=this.batchImpact(candidates,revision,graphInput),previous=this.events();
      const originals=candidates.map(c=>({chapter:this.chapter(c.chapter.number)!,events:previous.filter(e=>e.chapter===c.chapter.number).map(e=>({...e,status:"draft" as const})),expectedRevision:revision}));
      this.db.prepare("INSERT INTO revision_batches(payload,created) VALUES(?,?)").run(JSON.stringify({before:originals,graph:this.storyGraph(),after:candidates.map(c=>c.chapter),afterGraph:impact.graph,revision}),Date.now());
      for(const c of candidates){
        const n=c.chapter.number,old=this.chapter(n)!;
        this.db.prepare("INSERT INTO canon_versions(chapter,payload,created) VALUES(?,?,?)").run(n,JSON.stringify({chapter:old,events:previous.filter(e=>e.chapter===n).map(e=>({...e,status:"draft"})),expectedRevision:revision}),Date.now());
        this.db.prepare("UPDATE chapters SET title=?,body=?,digest=? WHERE number=?").run(c.chapter.title,c.chapter.body,createHash("sha256").update(c.chapter.body).digest("hex"),n);
        this.db.prepare("DELETE FROM events WHERE chapter=?").run(n);
        this.index("chapter:"+n,c.chapter.title+"\n"+c.chapter.body);
      }
      const replaced=new Set(impact.chapters);
      for(const e of impact.events)if(replaced.has(e.chapter))this.db.prepare("INSERT INTO events VALUES(?,?,?)").run(e.id,e.chapter,JSON.stringify(e));
      this.db.exec("DELETE FROM latest_events");for(const e of this.events())this.projectEvent(e);
      if(graphInput!==undefined)this.setSetting("story-graph",JSON.stringify(impact.graph));
      const beforeState=previous.filter(event=>replaced.has(event.chapter));
      const afterState=impact.events.filter(event=>replaced.has(event.chapter));
      const review=reviewOnlyOnStateChange&&JSON.stringify(beforeState)===JSON.stringify(afterState)?[]:impact.review;
      const pending=this.pendingHistoryReview().filter(n=>reviewOnlyOnStateChange||!replaced.has(n));
      this.setSetting("history-review",JSON.stringify([...new Set([...pending,...review])].sort((a,b)=>a-b)));
      this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");
      return {chapters:impact.chapters,affected:impact.affected,review};
    }catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  revisionBatches(){
    return this.db.prepare("SELECT id,payload,created FROM revision_batches ORDER BY id DESC LIMIT 100").all().map(r=>{const data=JSON.parse(String(r.payload));return {id:Number(r.id),created:Number(r.created),chapters:(data.before as Candidate[]).map(c=>c.chapter.number),revision:Number(data.revision)};});
  }
  restoreRevisionBatch(id:number,expectedRevision:number,approved:boolean){
    if(approved!==true||!Number.isSafeInteger(id)||expectedRevision!==this.revision())throw Error("Confirm current rollback");
    const row=this.db.prepare("SELECT id,payload FROM revision_batches ORDER BY id DESC LIMIT 1").get();
    if(!row||Number(row.id)!==id)throw Error("Only the latest revision batch can be reverted directly");
    const data=JSON.parse(String(row.payload)) as {before:Candidate[];graph:StoryGraph;after:Chapter[];afterGraph?:StoryGraph};
    if(!data.afterGraph||JSON.stringify(this.storyGraph())!==JSON.stringify(data.afterGraph))throw Error("Story graph changed since this batch; revise manually");
    for(const c of data.after)if(JSON.stringify(this.chapter(c.number))!==JSON.stringify(c))throw Error("Chapter changed since this batch");
    return this.reviseBatch(data.before.map(c=>({...c,expectedRevision})),expectedRevision,true,data.graph);
  }
  reviseCanon(candidate:Candidate,approved:boolean,reviewOnlyOnStateChange=false){
    const result=this.reviseBatch([candidate],candidate.expectedRevision,approved,undefined,reviewOnlyOnStateChange);
    return {chapter:candidate.chapter.number,affected:result.affected,review:result.review};
  }
  acknowledgeHistory(number:number,expectedRevision:number,approved:boolean){
    if(approved!==true||!Number.isSafeInteger(number)||!this.pendingHistoryReview().includes(number))throw Error("Confirm an affected chapter");
    this.db.exec("BEGIN IMMEDIATE");try{if(expectedRevision!==this.revision())throw Error("Stale review");this.setSetting("history-review",JSON.stringify(this.pendingHistoryReview().filter(n=>n!==number)));this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");}catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  validateBackfill(c:Candidate){
    const original=this.chapter(c.chapter.number);
    if(!original||original.title!==c.chapter.title||original.body!==c.chapter.body||c.expectedRevision!==this.revision())throw Error("Historical manuscript or revision changed");
    const history=this.events(),number=c.chapter.number;
    if(history.some(e=>e.chapter===number))throw Error("Chapter already has confirmed events; use a branch for corrections");
    const proposed=c.events.map(e=>{
      if(e.status!=="draft"||e.chapter!==number||e.source.chapterId!==String(number)||!e.source.quote||!original.body.includes(e.source.quote))throw Error("Invalid historical evidence");
      return {...e,status:"canonical" as const};
    });
    const before=history.filter(e=>e.chapter<number);
    const violations=checkConstraints(before,proposed,this.constraints());if(violations.length)throw Error(violations.map(v=>v.message).join("; "));
    projectNarrative([...history,...proposed].sort((a,b)=>a.chapter-b.chapter));
    return proposed;
  }
  commitBackfill(c:Candidate,approved:boolean){
    if(approved!==true)throw Error("Author approval required");
    if(!c.events.length)throw Error("No historical events to commit");
    this.db.exec("BEGIN IMMEDIATE");
    try{
      const accepted=this.validateBackfill(c);
      for(const e of accepted)this.db.prepare("INSERT INTO events VALUES(?,?,?)").run(e.id,e.chapter,JSON.stringify(e));
      this.db.exec("DELETE FROM latest_events");for(const e of this.events())this.projectEvent(e);
      this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");
    }catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  recoverJob(id:string){
    const job=this.job(id);
    if(!job||!["failed","pending","running"].includes(job.status))throw Error("No interrupted job");
    const write=(job.stages["repair-final"]??job.stages.write) as {chapter?:Chapter}|undefined,c=write?.chapter;
    if(!c||typeof c.body!=="string"||!c.body.trim()||c.number!==this.chapterCount()+1)throw Error("No recoverable manuscript");
    this.db.exec("BEGIN IMMEDIATE");try{
      this.saveWorkingCopy(c.title,c.body,c.number);this.setJobStatus(id,"discarded");this.db.exec("COMMIT");return c;
    }catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  discardDraft(id:string,jobId?:string){
    this.db.exec("BEGIN IMMEDIATE");try{this.db.prepare("DELETE FROM drafts WHERE id=?").run(id);if(id==="current")this.clearWorkingCopy();if(jobId)this.setJobStatus(jobId,"discarded");this.db.exec("COMMIT");}catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  revision(){return Number(this.db.prepare("SELECT revision FROM meta WHERE id=1").get()!.revision);}
  chapters(): Chapter[] {return this.db.prepare("SELECT number,title,body FROM chapters ORDER BY number").all().map(r=>({number:Number(r.number),title:String(r.title),body:String(r.body)}));}
  events(): NarrativeEvent[]{return this.db.prepare("SELECT payload FROM events ORDER BY chapter,rowid").all().map(r=>JSON.parse(String(r.payload)));}
  private projectEvent(e:NarrativeEvent){this.db.prepare("INSERT INTO latest_events VALUES(?,?,?) ON CONFLICT(entity,field) DO UPDATE SET payload=excluded.payload").run(e.entityId,eventKey(e),JSON.stringify(e));}
  latestEvents():NarrativeEvent[]{return this.db.prepare("SELECT payload FROM latest_events ORDER BY entity,field").all().map(r=>JSON.parse(String(r.payload)));}
  state(chapter=Infinity){
    if(chapter!==Infinity)return projectNarrative(this.events(),chapter);
    const state=new Map<string,Map<string,string>>();
    for(const e of this.latestEvents()){const entity=state.get(e.entityId)??new Map<string,string>();entity.set(eventKey(e),e.value);state.set(e.entityId,entity);}
    return state;
  }
  constraints():Constraint[]{const s=this.getSetting("constraints");return s?validateConstraints(JSON.parse(s)):[];}
  setConstraints(raw:unknown){const rules=validateConstraints(raw);this.db.exec("BEGIN IMMEDIATE");try{this.setSetting("constraints",JSON.stringify(rules));this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");}catch(e){this.db.exec("ROLLBACK");throw e;}}

  putDocument(id:string,title:string,body:string,required=false,meta?:KnowledgeMeta){
    const m=parseKnowledgeMeta(meta);
    if(!id || (id.startsWith("chapter:") || id.startsWith("state:") || id.startsWith("runtime-") || id.startsWith("chunk:")) || !title || !body.trim()) throw new Error("Invalid document");
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.prepare("INSERT INTO documents(id,title,body,required,status,category,effective_chapter) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,body=excluded.body,required=excluded.required,status=excluded.status,category=excluded.category,effective_chapter=excluded.effective_chapter").run(id,title,body,Number(required),m.status,m.category,m.effectiveChapter);
      this.index(id,title+"\n"+body);
      this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");
    } catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  private deleteChunks(id:string){this.db.prepare("DELETE FROM chunk_search WHERE rowid IN (SELECT id FROM chunks WHERE parent=?)").run(id);this.db.prepare("DELETE FROM chunks WHERE parent=?").run(id);}
  private indexChunks(id:string,text:string){
   this.deleteChunks(id);
   const insert=this.db.prepare("INSERT INTO chunks(parent,start,end,text) VALUES(?,?,?,?)"),fts=this.db.prepare("INSERT INTO chunk_search(rowid,terms) VALUES(?,?)");
   for(const c of splitText(text)){const row=insert.run(id,c.start,c.end,c.text);fts.run(row.lastInsertRowid,indexTerms(c.text));}
  }
  private index(id:string,text:string){this.db.prepare("DELETE FROM search WHERE id=?").run(id);this.db.prepare("INSERT INTO search VALUES(?,?)").run(id,text);this.indexChunks(id,text);}
  embeddingStats(model:string){const total=Number(this.db.prepare("SELECT COUNT(*) AS n FROM chunks").get()!.n),indexed=Number(this.db.prepare("SELECT COUNT(*) AS n FROM embeddings WHERE model=?").get(model)!.n);return {total,indexed};}
  async buildEmbeddings(provider:EmbeddingProvider,signal?:AbortSignal,onProgress?:(indexed:number,total:number)=>void){
    // Explicit user action; completed batches persist, cancelled batches can be retried.
    while(true){
      signal?.throwIfAborted();
      const rows=this.db.prepare("SELECT c.id,c.text FROM chunks c WHERE NOT EXISTS (SELECT 1 FROM embeddings e WHERE e.chunk=c.id AND e.model=?) ORDER BY c.id LIMIT 16").all(provider.model);
      if(!rows.length)return this.embeddingStats(provider.model);
      const vectors=await provider.embed(rows.map(r=>String(r.text)),signal);
      if(vectors.length!==rows.length)throw Error("Embedding count mismatch");
      signal?.throwIfAborted();
      this.db.exec("BEGIN IMMEDIATE");
      try{
       const insert=this.db.prepare("INSERT OR REPLACE INTO embeddings VALUES(?,?,?)");
       for(let i=0;i<rows.length;i++)insert.run(Number(rows[i].id),provider.model,JSON.stringify(unitVector(vectors[i])));
       this.db.exec("COMMIT");
      }catch(e){this.db.exec("ROLLBACK");throw e;}
      const stats=this.embeddingStats(provider.model);onProgress?.(stats.indexed,stats.total);
    }
  }
  async semanticContext(query:string,recent:number,provider:EmbeddingProvider,signal?:AbortSignal):Promise<ContextRecord[]>{
    if(!query.trim()||!this.embeddingStats(provider.model).indexed)return [];
    const [q]=await provider.embed([query],signal),vector=unitVector(q);
    const max=this.chapterCount(),metadata=new Map(this.documentList().map(d=>[d.id,d])),skip=new Set([...metadata.values()].filter(d=>d.required||!knowledgeAvailable(d,max)).map(d=>d.id));
    const hits:{row:Record<string,unknown>;similarity:number}[]=[];
    for(const row of this.db.prepare("SELECT c.parent,c.start,c.end,c.text,e.vector FROM embeddings e JOIN chunks c ON c.id=e.chunk WHERE e.model=?").iterate(provider.model)){
      const parent=String(row.parent);if(skip.has(parent)||parent.startsWith("chapter:")&&Number(parent.slice(8))>max-recent)continue;
      const similarity=cosine(vector,JSON.parse(String(row.vector)));if(similarity>0.25)hits.push({row,similarity});
    }
    return hits.sort((a,b)=>b.similarity-a.similarity).slice(0,30).map(({row,similarity})=>{const parent=String(row.parent),start=Number(row.start);return {id:"chunk:"+JSON.stringify([parent,start]),source:(parent.startsWith("chapter:")?parent:"document:"+parent)+"#"+start+"-"+row.end,text:knowledgeLabel(metadata.get(parent)??{status:"canonical",category:"notes",effectiveChapter:0})+String(row.text),required:false,score:similarity*15,layer:metadata.get(parent)?.status==="planned"?"outline":"history",reason:["local-semantic:"+similarity.toFixed(3)]};});
  }
  private indexedContext(query:string,recent:number):ContextRecord[]{
    const entities=this.entities(),expanded=expandQuery(query,entities),terms=queryTerms(query,entities),out:ContextRecord[]=[],seen=new Set<string>(),recentIds=new Set<number>();
    const chapter=this.chapterCount(),metadata=new Map(this.documentList().map(d=>[d.id,d]));
    for(const row of this.db.prepare("SELECT * FROM documents WHERE required=1 ORDER BY id").all()){
      const meta=this.documentMeta(row);if(!knowledgeAvailable(meta,chapter))continue;
      const id=String(row.id);seen.add(id);out.push({id,source:"document:"+id,text:knowledgeLabel(meta)+String(row.title)+"\n"+String(row.body),required:true,score:100,layer:meta.status==="planned"?"outline":"rules",reason:["author-required"]});
    }
    const rows=this.db.prepare("SELECT number,title,body FROM chapters ORDER BY number DESC LIMIT ?").all(Math.max(1,Math.min(10,recent))).reverse();
    for(let i=0;i<rows.length;i++){const row=rows[i],number=Number(row.number),id="chapter:"+number;seen.add(id);recentIds.add(number);out.push({id,source:id,text:String(row.title)+"\n"+String(row.body),required:true,score:50-i,layer:"recent",reason:["recent-chapter"]});}
    if(terms.length){
      const q=terms.map(t=>'"'+t.replaceAll('"','""')+'"').join(" OR ");
      const matches=this.db.prepare("SELECT c.*,bm25(chunk_search) AS rank FROM chunk_search JOIN chunks c ON c.id=chunk_search.rowid WHERE chunk_search MATCH ? AND (c.parent LIKE 'chapter:%' OR EXISTS (SELECT 1 FROM documents d WHERE d.id=c.parent AND d.required=0 AND (d.status='planned' OR (d.status='canonical' AND d.effective_chapter<=?)))) ORDER BY rank,c.id LIMIT 240").all(q,chapter);
      for(const row of matches){
        const parent=String(row.parent),meta=metadata.get(parent);if(seen.has(parent)||meta&&!knowledgeAvailable(meta,chapter))continue;
        const text=String(row.text),start=Number(row.start),end=Number(row.end),r=scoreExpandedChunk(text,expanded);
        if(r.score<=0)continue;
        const source=(parent.startsWith("chapter:")?parent:"document:"+parent)+"#"+start+"-"+end;
        out.push({id:"chunk:"+JSON.stringify([parent,start]),source,text:meta?knowledgeLabel(meta)+text:text,required:false,score:r.score+Math.min(5,Math.abs(Number(row.rank))),layer:meta?.status==="planned"?"outline":"history",reason:["indexed-chunk",...r.reason]});
      }
    }
    for(const e of this.latestEvents()){
      const text=JSON.stringify({entity:e.entityId,kind:e.kind??"state",field:e.field,value:e.value,quote:e.source.quote});
      const match=expanded.terms.filter(t=>text.includes(t)).length,active=e.kind==="foreshadowing"&&e.value!=="resolved";
      if(match||active||recentIds.has(e.chapter))out.push({id:"state:"+e.id,source:"chapter:"+e.chapter,text,required:false,score:20+match*5+(active?5:0),layer:"state",reason:active?["unresolved-foreshadowing"]:["state-match"]});
    }
    return out;
  }
  entities():EntityLink[]{const raw=this.getSetting("entities");return raw?validateEntities(JSON.parse(raw)):[];}
  setEntities(raw:unknown){const e=validateEntities(raw);this.db.exec("BEGIN IMMEDIATE");try{this.setSetting("entities",JSON.stringify(e));this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");}catch(err){this.db.exec("ROLLBACK");throw err;}}
  context(query:string,recent=2,enhanced=false):ContextRecord[]{
    if(enhanced)return this.indexedContext(query,recent);
    const entities:EntityLink[]=[];
    const expanded=expandQuery(query,entities);
    if(enhanced)query=expanded.terms.join(" ");
    const selected=new Map<string,ContextRecord>();
    const hits=new Map<string,number>();
    if([...query.trim()].length>=3){
      const words=query.trim().split(/\s+/).filter(w=>[...w].length>=3).slice(0,12);
      if(words.length){
        const q=words.map(w=>'"'+w.replaceAll('"','""')+'"').join(" OR ");
        for(const row of this.db.prepare("SELECT id,bm25(search) AS rank FROM search WHERE search MATCH ? ORDER BY rank LIMIT 40").all(q)) hits.set(String(row.id),1+Math.abs(Number(row.rank)));
      }
    }
    // Literal fallback also covers two-character Chinese names.
    const tokens=query.trim().split(/\s+/).filter(Boolean);
    for(const d of this.db.prepare("SELECT * FROM documents").all()){
      const meta=this.documentMeta(d);if(!knowledgeAvailable(meta,this.chapterCount()))continue;
      const id=String(d.id), text=knowledgeLabel(meta)+String(d.title)+"\n"+String(d.body);
      const score=(hits.get(id)??0)+tokens.filter(t=>text.includes(t)).length;
      if(enhanced||d.required || score) selected.set(id,{id,source:"document:"+id,text,required:Boolean(d.required),score,layer:d.required?"rules":"history"});
    }
    const chapters=this.chapters();
    const recentIds=new Set(chapters.slice(-Math.max(1,recent)).map(c=>c.number));
    for(const c of chapters){
      const id="chapter:"+c.number,score=(hits.get(id)??0)+tokens.filter(t=>c.body.includes(t)).length;
      if(enhanced||recentIds.has(c.number)||score) selected.set(id,{id,source:id,text:c.title+"\n"+c.body,required:recentIds.has(c.number),score,layer:recentIds.has(c.number)?"recent":"history"});
    }
    // Current state has provenance, not merely a detached generated summary.
    const latest=new Map<string,NarrativeEvent>();
    for(const e of this.latestEvents())latest.set(JSON.stringify([e.entityId,eventKey(e)]),e);
    for(const e of latest.values()){
      const text=JSON.stringify({entity:e.entityId,kind:e.kind??"state",field:e.field,value:e.value,quote:e.source.quote});
      const matches=tokens.filter(t=>text.includes(t)).length;
      const active=e.kind==="foreshadowing"&&e.value!=="resolved";
      if(matches||active||recentIds.has(e.chapter)){
        const id="state:"+e.id;
        selected.set(id,{id,source:"chapter:"+e.chapter,text,required:false,score:20+matches*5+(active?5:0),layer:"state",reason:active?["unresolved-foreshadowing"]:["state-match"]});
      }
    }
    return enhanced?rankRecords([...selected.values()],query,{entities}):[...selected.values()];
  }
  // Fork from an approved chapter. Current reference documents are copied
  // intentionally; the author must review any references describing later canon.
  fork(targetPath:string,through:number,parent?:string){
    const chapters=this.chapters(),events=this.events();
    if(!Number.isSafeInteger(through)||through<0||through>chapters.length)throw new Error("Invalid fork chapter");
    const target=new NovelStore(targetPath);
    try{
      if(target.chapters().length||target.documents().length||target.revision()!==0)throw new Error("Fork target not empty");
      for(const doc of this.documents())if(doc.status!=="canonical"||doc.effectiveChapter<=through)target.putDocument(doc.id,doc.title,doc.body,doc.required,doc);
      for(const key of ["skill-modules","skill-root","project-config","entities","volumes","outline-v1"]){const value=this.getSetting(key);if(value!==undefined)target.setSetting(key,value);}
      for(const chapter of chapters.filter(c=>c.number<=through)){
        target.saveDraft("fork",{chapter,events:events.filter(e=>e.chapter===chapter.number).map(e=>({...e,status:"draft"})),expectedRevision:target.revision()});
        target.commit("fork",true);
      }
      const constraints=this.getSetting("constraints");if(constraints!==undefined)target.setSetting("constraints",constraints);
      const graph=this.storyGraph(),points=graph.points.filter(p=>p.chapter<=through),ids=new Set(points.map(p=>p.id));
      target.setSetting("story-graph",JSON.stringify({...graph,points:points.map(p=>({...p,causes:p.causes.filter(id=>ids.has(id))})),revelations:graph.revelations.filter(r=>ids.has(r.point)&&ids.has(r.sourcePoint)),knowledgeUses:(graph.knowledgeUses??[]).filter(r=>ids.has(r.point)),foreshadows:graph.foreshadows.filter(f=>ids.has(f.setup)).map(f=>({...f,payoff:f.payoff&&ids.has(f.payoff)?f.payoff:undefined}))}));
      target.setSetting("memory-v1",JSON.stringify(this.summaries().filter(s=>s.end<=through)));
      target.setSetting("history-review",JSON.stringify(this.pendingHistoryReview().filter(n=>n<=through)));
      target.setSetting("forked-at",String(through));
      if(parent)target.setSetting("forked-from",parent);
    }finally{target.close();}
  }
  saveDraft(id:string,candidate:Candidate,jobId?:string){
   if(!id)throw new Error("Missing draft ID");
   const payload=JSON.stringify(candidate);
   this.db.exec("BEGIN IMMEDIATE");
   try{
    this.db.prepare("INSERT INTO drafts VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload").run(id,payload);
    if(id==="current"){
      const last=this.db.prepare("SELECT payload FROM draft_versions WHERE chapter=? ORDER BY id DESC LIMIT 1").get(candidate.chapter.number);
      if(last?.payload!==payload)this.db.prepare("INSERT INTO draft_versions(chapter,payload,created) VALUES(?,?,?)").run(candidate.chapter.number,payload,Date.now());
      this.db.prepare("DELETE FROM draft_versions WHERE chapter=? AND id NOT IN (SELECT id FROM draft_versions WHERE chapter=? ORDER BY id DESC LIMIT 50)").run(candidate.chapter.number,candidate.chapter.number);
      this.clearWorkingCopy();
    }
    if(jobId)this.setJobStatus(jobId,"awaiting_approval");
    this.db.exec("COMMIT");
   }catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  loadDraft(id:string):Candidate|undefined{const r=this.db.prepare("SELECT payload FROM drafts WHERE id=?").get(id);return r?JSON.parse(String(r.payload)):undefined;}
  commit(id:string,approved:boolean,jobId?:string,replacement?:Candidate){
    if(approved!==true)throw new Error("Author approval required");
    this.db.exec("BEGIN IMMEDIATE");
    try{
      if(this.pendingHistoryReview().length)throw Error("Review affected historical chapters before continuing");
      const c=replacement??this.loadDraft(id); if(!c)throw new Error("Unknown draft");
      if(c.expectedRevision!==this.revision())throw new Error("Stale draft");
      const {chapter,events}=c;
      const last=Number(this.db.prepare("SELECT COALESCE(MAX(number),0) AS n FROM chapters").get()!.n);
      if(chapter.number!==last+1||!chapter.title.trim()||!chapter.body.trim())throw new Error("Invalid chapter");
      const accepted=events.map(e=>{
        if(e.status!=="draft"||e.chapter!==chapter.number||e.source.chapterId!==String(chapter.number)||!e.source.quote||!chapter.body.includes(e.source.quote))throw new Error("Unverified event evidence");
        return {...e,status:"canonical" as const};
      });
      this.validateCandidateGraph(c);
      const history=this.events();projectNarrative([...history,...accepted]);
      const violations=checkConstraints(history,accepted,this.constraints());if(violations.length)throw Error(violations.map(v=>v.message).join("; "));
      this.db.prepare("INSERT INTO chapters VALUES(?,?,?,?)").run(chapter.number,chapter.title,chapter.body,createHash("sha256").update(chapter.body).digest("hex"));
      for(const e of accepted){this.db.prepare("INSERT INTO events VALUES(?,?,?)").run(e.id,e.chapter,JSON.stringify(e));this.projectEvent(e);}
      this.index("chapter:"+chapter.number,chapter.title+"\n"+chapter.body);
      if(c.graph)this.setSetting("story-graph",JSON.stringify(parseStoryGraph(c.graph)));
      this.db.prepare("DELETE FROM drafts WHERE id=?").run(id);
      if(id==="current")this.clearWorkingCopy();
      if(jobId)this.setJobStatus(jobId,"committed");
      this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");
    }catch(e){this.db.exec("ROLLBACK");throw e;}
  }
}
