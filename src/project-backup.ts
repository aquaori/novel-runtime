import {NovelStore,type Chapter} from "./store.js";
import {parseProjectConfig,defaultConfig,type ProjectConfig} from "./project-config.js";
import {eventKinds,projectNarrative,type NarrativeEvent} from "./narrative.js";
import {validateEntities,type EntityLink} from "./retrieval.js";
import {validateConstraints,type Constraint} from "./constraints.js";
import {parseVolumes,type Volume} from "./library.js";
import {parseKnowledgeMeta,type KnowledgeMeta} from "./knowledge.js";
import {parsePlan,type PlanNode} from "./planner.js";
import {parseStoryGraph,auditStoryGraph,emptyGraph,type StoryGraph} from "./story-graph.js";
import {parseMemory,type MemorySummary} from "./memory.js";
type Document={id:string;title:string;body:string;required:boolean}&KnowledgeMeta;
export interface ProjectBackup {format:"novel-runtime/project-v1";config:ProjectConfig;chapters:Chapter[];events:NarrativeEvent[];documents:Document[];entities?:EntityLink[];constraints?:Constraint[];volumes?:Volume[];outline?:PlanNode[];historyReview?:number[];storyGraph?:StoryGraph;summaries?:MemorySummary[];}
export function exportProject(store:NovelStore):ProjectBackup{
 const raw=store.getSetting("project-config");
 return {format:"novel-runtime/project-v1",config:raw?parseProjectConfig(JSON.parse(raw)):defaultConfig,chapters:store.chapters(),events:store.events(),documents:store.documents(),entities:store.entities(),constraints:store.constraints(),volumes:store.volumes(),outline:store.plan(),historyReview:store.pendingHistoryReview(),storyGraph:store.storyGraph(),summaries:store.summaries()};
}
function record(x:unknown):Record<string,unknown>{if(!x||typeof x!=="object"||Array.isArray(x))throw Error("Invalid backup record");return x as Record<string,unknown>;}
function str(x:unknown,max:number){if(typeof x!=="string"||!x.trim()||x.length>max)throw Error("Invalid backup string");return x;}
function list(x:unknown,max:number){if(!Array.isArray(x)||x.length>max)throw Error("Invalid backup list");return x;}
export function parseBackup(raw:unknown):ProjectBackup{
 const r=record(raw);if(r.format!=="novel-runtime/project-v1")throw Error("Unsupported backup version");
 const config=parseProjectConfig(r.config);
 const chapters=list(r.chapters,100000).map((x,i)=>{const c=record(x);if(c.number!==i+1)throw Error("Non-contiguous chapter numbers");return {number:i+1,title:str(c.title,500),body:str(c.body,1000000)};});
 const seen=new Set<string>();
 const documents=list(r.documents,100000).map(x=>{const d=record(x),id=str(d.id,200);if(seen.has(id)||id.startsWith("chapter:")||id.startsWith("state:")||id.startsWith("runtime-")||id.startsWith("chunk:")||typeof d.required!=="boolean")throw Error("Invalid document ID");seen.add(id);return {id,title:str(d.title,500),body:str(d.body,1000000),required:d.required,...parseKnowledgeMeta(d)};});
 const events=list(r.events,1000000).map(x=>{
  const e=record(x),source=record(e.source),chapter=Number(e.chapter);
  if(e.status!=="canonical"||!Number.isSafeInteger(chapter)||chapter<1||chapter>chapters.length||e.chapter!==chapter||source.chapterId!==String(chapter))throw Error("Invalid backup event");
  const quote=str(source.quote,10000);if(!chapters[chapter-1].body.includes(quote))throw Error("Unverified backup evidence");
  const kind=e.kind??"state";if(!eventKinds.includes(kind as NarrativeEvent["kind"] & string))throw Error("Invalid event kind");
  if(typeof e.value!=="string"||e.value.length>10000||e.previousValue!==undefined&&typeof e.previousValue!=="string")throw Error("Invalid event value");
  return {id:str(e.id,100),chapter,entityId:str(e.entityId,200),field:str(e.field,200),value:e.value,kind:e.kind as NarrativeEvent["kind"],previousValue:e.previousValue as string|undefined,source:{chapterId:String(chapter),quote},status:"canonical" as const};
 });
 const historyReview=list(r.historyReview??[],100000).map(n=>{if(!Number.isSafeInteger(n)||Number(n)<1||Number(n)>chapters.length)throw Error("Invalid history review queue");return Number(n);});
 const storyGraph=parseStoryGraph(r.storyGraph??emptyGraph);if(auditStoryGraph(storyGraph,n=>chapters[n-1]?.body,chapters.length).some(i=>i.severity==="error"))throw Error("Invalid story graph evidence");
 projectNarrative(events);
 return {format:"novel-runtime/project-v1",config,chapters,events,documents,entities:validateEntities(r.entities??[]),constraints:validateConstraints(r.constraints??[]),volumes:parseVolumes(r.volumes??[]),outline:parsePlan(r.outline??[]),historyReview:[...new Set(historyReview)],storyGraph,summaries:parseMemory(r.summaries??[]).filter(x=>x.end<=chapters.length)};
}
// Caller must use a fresh branch file and remove it if restoration fails.
export function restoreProject(store:NovelStore,raw:unknown){
 const p=parseBackup(raw);
 if(store.revision()!==0||store.chapters().length||store.documents().length||store.loadDraft("current"))throw Error("Restore requires an empty store");
 store.setSetting("project-config",JSON.stringify(p.config));
 for(const d of p.documents)store.putDocument(d.id,d.title,d.body,d.required,d);
 const groups=new Map<number,NarrativeEvent[]>();for(const e of p.events){const group=groups.get(e.chapter)??[];group.push({...e,status:"draft"});groups.set(e.chapter,group);}
 for(const chapter of p.chapters){store.saveDraft("restore",{chapter,events:groups.get(chapter.number)??[],expectedRevision:store.revision()});store.commit("restore",true);}
 store.setEntities(p.entities??[]);store.setConstraints(p.constraints??[]);store.setVolumes(p.volumes??[]);if(p.outline?.length)store.setPlan(p.outline,store.revision(),true);store.setSetting("history-review",JSON.stringify(p.historyReview??[]));if(p.storyGraph)store.setStoryGraph(p.storyGraph,store.revision(),true);store.setSetting("memory-v1",JSON.stringify(p.summaries??[]));
}
