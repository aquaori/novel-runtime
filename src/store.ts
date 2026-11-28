import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { projectNarrative, eventKey, type NarrativeEvent } from "./narrative.js";
import type { ContextRecord } from "./context.js";
import {rankRecords,expandQuery,validateEntities,type EntityLink} from "./retrieval.js";
import {checkConstraints,validateConstraints,type Constraint} from "./constraints.js";
import {parseVolumes,type Volume} from "./library.js";

export interface WorkingCopy {number:number;title:string;body:string;revision:number;updatedAt:number;}
export interface Chapter { number: number; title: string; body: string; }
export interface Candidate { chapter: Chapter; events: NarrativeEvent[]; expectedRevision: number; review?:string; included?:string[]; trace?:import("./context.js").CompiledContext["trace"]; estimatedTokens?:number; report?:import("./review.js").ReviewReport; }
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
    `);
    if(this.getSetting("latest-events-v1")!=="ready"){
      this.db.exec("BEGIN IMMEDIATE");try{this.db.exec("DELETE FROM latest_events");for(const e of this.events())this.projectEvent(e);this.setSetting("latest-events-v1","ready");this.db.exec("COMMIT");}catch(e){this.db.exec("ROLLBACK");this.db.close();throw e;}
    }
  }
  close(){this.db.close();}
  chapterCount(){return Number(this.db.prepare("SELECT COUNT(*) AS n FROM chapters").get()!.n);}
  volumes():Volume[]{const s=this.getSetting("volumes");return s?parseVolumes(JSON.parse(s)):[];}
  setVolumes(raw:unknown){const v=parseVolumes(raw);this.setSetting("volumes",JSON.stringify(v));}
  workingCopy():WorkingCopy|undefined{const s=this.getSetting("working-copy");return s?JSON.parse(s):undefined;}
  saveWorkingCopy(title:string,body:string,number:number){
   if(number!==this.chapterCount()+1||typeof title!=="string"||title.length>500||typeof body!=="string"||body.length>1000000)throw Error("Stale working copy");
   this.setSetting("working-copy",JSON.stringify({number,title,body,revision:this.revision(),updatedAt:Date.now()}));
  }
  clearWorkingCopy(){this.db.prepare("DELETE FROM settings WHERE key='working-copy'").run();}
  versions(chapter:number){return this.db.prepare("SELECT id,payload,created FROM draft_versions WHERE chapter=? ORDER BY id DESC LIMIT 50").all(chapter).map(r=>({id:Number(r.id),candidate:JSON.parse(String(r.payload)) as Candidate,created:Number(r.created)}));}
  recordUsage(job:string|undefined,stage:string,model:string,u:{inputTokens:number;outputTokens:number;totalTokens:number}){
   this.db.prepare("INSERT INTO model_usage(job,stage,model,input,output,total,at) VALUES(?,?,?,?,?,?,?)").run(job??null,stage,model,u.inputTokens,u.outputTokens,u.totalTokens,Date.now());
  }
  usage(job?:string){return this.db.prepare("SELECT stage,model,SUM(input) AS input,SUM(output) AS output,SUM(total) AS total,COUNT(*) AS calls FROM model_usage WHERE (? IS NULL OR job=?) GROUP BY stage,model").all(job??null,job??null);}
  importChapters(items:{title:string;body:string}[],approved:boolean){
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
  getSetting(key:string):string|undefined{const r=this.db.prepare("SELECT value FROM settings WHERE key=?").get(key);return r?String(r.value):undefined;}
  setSetting(key:string,value:string){this.db.prepare("INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(key,value);}
  beginJob(id:string,input:unknown){
    this.db.prepare("INSERT INTO jobs VALUES(?,?,?,?)").run(id,JSON.stringify(input),"pending","{}");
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
  documents(){return this.db.prepare("SELECT * FROM documents ORDER BY id").all().map(d=>({id:String(d.id),title:String(d.title),body:String(d.body),required:Boolean(d.required)}));}
  deleteDocument(id:string){
    this.db.exec("BEGIN IMMEDIATE");
    try{
      const result=this.db.prepare("DELETE FROM documents WHERE id=?").run(id);
      if(!result.changes)throw new Error("Unknown document");
      this.db.prepare("DELETE FROM search WHERE id=?").run(id);
      this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");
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

  putDocument(id:string,title:string,body:string,required=false){
    if(!id || (id.startsWith("chapter:") || id.startsWith("state:") || id.startsWith("runtime-")) || !title || !body.trim()) throw new Error("Invalid document");
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.prepare("INSERT INTO documents VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,body=excluded.body,required=excluded.required").run(id,title,body,Number(required));
      this.index(id,title+"\n"+body);
      this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");
    } catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  private index(id:string,text:string){this.db.prepare("DELETE FROM search WHERE id=?").run(id);this.db.prepare("INSERT INTO search VALUES(?,?)").run(id,text);}
  entities():EntityLink[]{const raw=this.getSetting("entities");return raw?validateEntities(JSON.parse(raw)):[];}
  setEntities(raw:unknown){const e=validateEntities(raw);this.db.exec("BEGIN IMMEDIATE");try{this.setSetting("entities",JSON.stringify(e));this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");}catch(err){this.db.exec("ROLLBACK");throw err;}}
  context(query:string,recent=2,enhanced=false):ContextRecord[]{
    const entities=enhanced?this.entities():[];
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
      const id=String(d.id), text=String(d.title)+"\n"+String(d.body);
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
  fork(targetPath:string,through:number){
    const chapters=this.chapters(),events=this.events();
    if(!Number.isSafeInteger(through)||through<0||through>chapters.length)throw new Error("Invalid fork chapter");
    const target=new NovelStore(targetPath);
    try{
      if(target.chapters().length||target.documents().length||target.revision()!==0)throw new Error("Fork target not empty");
      for(const doc of this.documents())target.putDocument(doc.id,doc.title,doc.body,doc.required);
      for(const key of ["skill-modules","skill-root","project-config","entities","volumes"]){const value=this.getSetting(key);if(value!==undefined)target.setSetting(key,value);}
      for(const chapter of chapters.filter(c=>c.number<=through)){
        target.saveDraft("fork",{chapter,events:events.filter(e=>e.chapter===chapter.number).map(e=>({...e,status:"draft"})),expectedRevision:target.revision()});
        target.commit("fork",true);
      }
      const constraints=this.getSetting("constraints");if(constraints!==undefined)target.setSetting("constraints",constraints);
      target.setSetting("forked-at",String(through));
    }finally{target.close();}
  }
  saveDraft(id:string,candidate:Candidate){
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
    this.db.exec("COMMIT");
   }catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  loadDraft(id:string):Candidate|undefined{const r=this.db.prepare("SELECT payload FROM drafts WHERE id=?").get(id);return r?JSON.parse(String(r.payload)):undefined;}
  commit(id:string,approved:boolean,jobId?:string){
    if(approved!==true)throw new Error("Author approval required");
    this.db.exec("BEGIN IMMEDIATE");
    try{
      const c=this.loadDraft(id); if(!c)throw new Error("Unknown draft");
      if(c.expectedRevision!==this.revision())throw new Error("Stale draft");
      const {chapter,events}=c;
      const last=Number(this.db.prepare("SELECT COALESCE(MAX(number),0) AS n FROM chapters").get()!.n);
      if(chapter.number!==last+1||!chapter.title.trim()||!chapter.body.trim())throw new Error("Invalid chapter");
      const accepted=events.map(e=>{
        if(e.status!=="draft"||e.chapter!==chapter.number||e.source.chapterId!==String(chapter.number)||!e.source.quote||!chapter.body.includes(e.source.quote))throw new Error("Unverified event evidence");
        return {...e,status:"canonical" as const};
      });
      const history=this.events();projectNarrative([...history,...accepted]);
      const violations=checkConstraints(history,accepted,this.constraints());if(violations.length)throw Error(violations.map(v=>v.message).join("; "));
      this.db.prepare("INSERT INTO chapters VALUES(?,?,?,?)").run(chapter.number,chapter.title,chapter.body,createHash("sha256").update(chapter.body).digest("hex"));
      for(const e of accepted){this.db.prepare("INSERT INTO events VALUES(?,?,?)").run(e.id,e.chapter,JSON.stringify(e));this.projectEvent(e);}
      this.index("chapter:"+chapter.number,chapter.title+"\n"+chapter.body);
      this.db.prepare("DELETE FROM drafts WHERE id=?").run(id);
      if(id==="current")this.clearWorkingCopy();
      if(jobId)this.setJobStatus(jobId,"committed");
      this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");
    }catch(e){this.db.exec("ROLLBACK");throw e;}
  }
}
