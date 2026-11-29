import {randomUUID} from "node:crypto";
import type {NovelStore,Chapter,Candidate} from "./store.js";
import type {ModelProvider} from "./provider.js";
import {parseStoryGraph,auditStoryGraph,type StoryGraph} from "./story-graph.js";
import type {Proposal} from "./proposals.js";
async function extractGraph(provider:ModelProvider,chapters:Chapter[],existing:StoryGraph):Promise<StoryGraph>{
 const start=chapters[0].number,end=chapters.at(-1)!.number;
 const raw=await provider.generate({instructions:"从指定正式章节提议叙事图谱增量。只返回 JSON 对象 {places:[],routes:[],points:[],revelations:[],knowledgeUses:[],foreshadows:[]}。points: id,title,chapter,tick,place(可选),actors,causes,quote(原文逐字引用)；places:id,title；routes:from,to,minTicks；revelations:id,person,fact,point,sourcePoint；knowledgeUses:id,person,fact,point；foreshadows:id,title,setup,payoff(可选),dueChapter(可选)。沿用已有 ID，新增 ID 不得重复，禁止覆盖或删除旧记录。tick 必须由原文明示或作者已有时间记录支持，无法确定就省略该事件。未确认移动时间或伏笔回收计划不得编造。只提议确定的记录，无则返回空数组。",context:JSON.stringify({chapters,existing})});
 const add=JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/g,""));
 if(!add||typeof add!=="object"||Array.isArray(add))throw Error("Invalid graph extraction");
 for(const k of ["places","routes","points","revelations","knowledgeUses","foreshadows"])if(add[k]!==undefined&&(!Array.isArray(add[k])||add[k].length>100))throw Error("Invalid graph increment");
 for(const point of add.points??[])if(!Number.isSafeInteger(point.chapter)||point.chapter<start||point.chapter>end)throw Error("Point outside selected chapters");
 const graph=parseStoryGraph({places:[...existing.places,...(add.places??[])],routes:[...existing.routes,...(add.routes??[])],points:[...existing.points,...(add.points??[])],revelations:[...existing.revelations,...(add.revelations??[])],knowledgeUses:[...(existing.knowledgeUses??[]),...(add.knowledgeUses??[])],foreshadows:[...existing.foreshadows,...(add.foreshadows??[])]});
 return graph;
}
export async function proposeGraph(store:NovelStore,provider:ModelProvider,start:number,end:number):Promise<Proposal>{
 const chapters=store.chapterRange(start,end),revision=store.revision(),graph=await extractGraph(provider,chapters,store.storyGraph());
 const issues=auditStoryGraph(graph,n=>store.chapter(n)?.body,store.chapterCount());if(issues.some(i=>i.severity==="error"))throw Error(issues.filter(i=>i.severity==="error").map(i=>i.message).join("; "));
 if(store.revision()!==revision)throw Error("Project changed");
 const proposal:Proposal={id:randomUUID(),revision,description:"第"+start+"–"+end+"章叙事图谱提案；需核对时间、人物和原文证据",change:{kind:"storyGraph",graph}};
 store.saveProposal(proposal.id,proposal);return proposal;
}

export async function prepareDraftGraph(store:NovelStore,provider:ModelProvider,candidate:Candidate):Promise<Candidate>{
 if(candidate.expectedRevision!==store.revision()||candidate.chapter.number!==store.chapterCount()+1)throw Error("Stale draft");
 const graph=await extractGraph(provider,[candidate.chapter],store.storyGraph());
 const next={...candidate,graph};
 store.validateCandidateGraph(next);
 return next;
}
