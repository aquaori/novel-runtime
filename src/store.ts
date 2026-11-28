import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { projectNarrative, type NarrativeEvent } from "./narrative.js";
import type { ContextRecord } from "./context.js";

export interface Chapter { number: number; title: string; body: string; }
export interface Candidate { chapter: Chapter; events: NarrativeEvent[]; expectedRevision: number; }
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
    `);
  }
  close(){this.db.close();}
  revision(){return Number(this.db.prepare("SELECT revision FROM meta WHERE id=1").get()!.revision);}
  chapters(): Chapter[] {return this.db.prepare("SELECT number,title,body FROM chapters ORDER BY number").all().map(r=>({number:Number(r.number),title:String(r.title),body:String(r.body)}));}
  events(): NarrativeEvent[]{return this.db.prepare("SELECT payload FROM events ORDER BY chapter,rowid").all().map(r=>JSON.parse(String(r.payload)));}
  state(chapter=Infinity){return projectNarrative(this.events(),chapter);}
  putDocument(id:string,title:string,body:string,required=false){
    if(!id || id.startsWith("chapter:") || !title || !body.trim()) throw new Error("Invalid document");
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.prepare("INSERT INTO documents VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,body=excluded.body,required=excluded.required").run(id,title,body,Number(required));
      this.index(id,title+"\n"+body);
      this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");
    } catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  private index(id:string,text:string){this.db.prepare("DELETE FROM search WHERE id=?").run(id);this.db.prepare("INSERT INTO search VALUES(?,?)").run(id,text);}
  context(query:string,recent=2):ContextRecord[]{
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
      if(d.required || score) selected.set(id,{id,source:"document:"+id,text,required:Boolean(d.required),score});
    }
    const chapters=this.chapters();
    const recentIds=new Set(chapters.slice(-Math.max(1,recent)).map(c=>c.number));
    for(const c of chapters){
      const id="chapter:"+c.number,score=(hits.get(id)??0)+tokens.filter(t=>c.body.includes(t)).length;
      if(recentIds.has(c.number)||score) selected.set(id,{id,source:id,text:c.title+"\n"+c.body,required:recentIds.has(c.number),score});
    }
    return [...selected.values()];
  }
  saveDraft(id:string,candidate:Candidate){if(!id)throw new Error("Missing draft ID");this.db.prepare("INSERT INTO drafts VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload").run(id,JSON.stringify(candidate));}
  loadDraft(id:string):Candidate|undefined{const r=this.db.prepare("SELECT payload FROM drafts WHERE id=?").get(id);return r?JSON.parse(String(r.payload)):undefined;}
  commit(id:string,approved:boolean){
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
      projectNarrative([...this.events(),...accepted]);
      this.db.prepare("INSERT INTO chapters VALUES(?,?,?,?)").run(chapter.number,chapter.title,chapter.body,createHash("sha256").update(chapter.body).digest("hex"));
      for(const e of accepted)this.db.prepare("INSERT INTO events VALUES(?,?,?)").run(e.id,e.chapter,JSON.stringify(e));
      this.index("chapter:"+chapter.number,chapter.title+"\n"+chapter.body);
      this.db.prepare("DELETE FROM drafts WHERE id=?").run(id);
      this.db.exec("UPDATE meta SET revision=revision+1 WHERE id=1; COMMIT");
    }catch(e){this.db.exec("ROLLBACK");throw e;}
  }
}
