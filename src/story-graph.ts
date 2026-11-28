export interface Place {id:string;title:string;}
export interface TravelEdge {from:string;to:string;minTicks:number;}
export interface StoryPoint {id:string;title:string;chapter:number;tick:number;place?:string;actors:string[];causes:string[];quote:string;}
export interface Revelation {id:string;person:string;fact:string;point:string;sourcePoint:string;}
export interface KnowledgeUse {id:string;person:string;fact:string;point:string;}
export interface Foreshadow {id:string;title:string;setup:string;payoff?:string;dueChapter?:number;}
export interface StoryGraph {places:Place[];routes:TravelEdge[];points:StoryPoint[];revelations:Revelation[];foreshadows:Foreshadow[];knowledgeUses?:KnowledgeUse[];}
export const emptyGraph:StoryGraph={places:[],routes:[],points:[],revelations:[],foreshadows:[],knowledgeUses:[]};
function obj(raw:unknown){if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Invalid story graph record");return raw as Record<string,unknown>;}
function str(raw:unknown,max=200){if(typeof raw!=="string"||!raw.trim()||raw.length>max)throw Error("Invalid story graph string");return raw;}
function list(raw:unknown,max=10000){if(!Array.isArray(raw)||raw.length>max)throw Error("Invalid story graph list");return raw;}
function int(raw:unknown,min=0){if(typeof raw!=="number"||!Number.isSafeInteger(raw)||raw<min||raw>1000000000000)throw Error("Invalid story time or chapter");return raw;}
function ids<T extends {id:string}>(rows:T[]){const result=new Map<string,T>();for(const r of rows){if(result.has(r.id))throw Error("Duplicate graph ID: "+r.id);result.set(r.id,r);}return result;}
export function parseStoryGraph(raw:unknown):StoryGraph{
 const x=obj(raw);
 const places=list(x.places??[]).map(v=>{const r=obj(v);return {id:str(r.id),title:str(r.title)};});
 const routes=list(x.routes??[]).map(v=>{const r=obj(v);return {from:str(r.from),to:str(r.to),minTicks:int(r.minTicks)};});
 const points=list(x.points??[]).map(v=>{const r=obj(v);return {id:str(r.id),title:str(r.title,500),chapter:int(r.chapter,1),tick:int(r.tick),place:r.place===undefined?undefined:str(r.place),actors:[...new Set(list(r.actors,100).map(x=>str(x)))],causes:[...new Set(list(r.causes,100).map(x=>str(x)))],quote:str(r.quote,10000)};});
 const revelations=list(x.revelations??[]).map(v=>{const r=obj(v);return {id:str(r.id),person:str(r.person),fact:str(r.fact,1000),point:str(r.point),sourcePoint:str(r.sourcePoint)};});
 const knowledgeUses=list(x.knowledgeUses??[]).map(v=>{const r=obj(v);return {id:str(r.id),person:str(r.person),fact:str(r.fact,1000),point:str(r.point)};});
 const foreshadows=list(x.foreshadows??[]).map(v=>{const r=obj(v);return {id:str(r.id),title:str(r.title),setup:str(r.setup),payoff:r.payoff===undefined?undefined:str(r.payoff),dueChapter:r.dueChapter===undefined?undefined:int(r.dueChapter,1)};});
 const byPlace=ids(places),byPoint=ids(points);ids(revelations);ids(foreshadows);ids(knowledgeUses);
 const routeIds=new Set<string>();for(const r of routes){const k=JSON.stringify([r.from,r.to]);if(!byPlace.has(r.from)||!byPlace.has(r.to)||r.from===r.to||routeIds.has(k))throw Error("Invalid travel route");routeIds.add(k);}
 for(const p of points){if(p.place&&!byPlace.has(p.place))throw Error("Unknown location: "+p.place);for(const id of p.causes){const cause=byPoint.get(id);if(!cause||cause.id===p.id||cause.tick>p.tick)throw Error("Invalid causal link: "+p.id);}}
 // Kahn DAG, allowing simultaneous causes but not cycles.
 const counts=new Map(points.map(p=>[p.id,p.causes.length])),edges=new Map<string,string[]>();
 for(const p of points)for(const c of p.causes){const a=edges.get(c)??[];a.push(p.id);edges.set(c,a);}
 const q=points.filter(p=>!p.causes.length).map(p=>p.id);let visited=0;
 while(q.length){const id=q.pop()!;visited++;for(const n of edges.get(id)??[]){const c=counts.get(n)!-1;counts.set(n,c);if(!c)q.push(n);}}
 if(visited!==points.length)throw Error("Causal cycle");
 for(const r of revelations){const at=byPoint.get(r.point),source=byPoint.get(r.sourcePoint);if(!at||!source||!at.actors.includes(r.person)||source.tick>at.tick)throw Error("Invalid knowledge acquisition: "+r.id);}
 for(const u of knowledgeUses){const at=byPoint.get(u.point);if(!at||!at.actors.includes(u.person))throw Error("Invalid knowledge use: "+u.id);}
 for(const f of foreshadows){const setup=byPoint.get(f.setup),payoff=f.payoff?byPoint.get(f.payoff):undefined;if(!setup||f.payoff&&(!payoff||payoff.chapter<setup.chapter)||f.dueChapter!==undefined&&f.dueChapter<setup.chapter)throw Error("Invalid foreshadow: "+f.id);}
 return {places,routes,points,revelations,foreshadows,knowledgeUses};
}
export interface GraphIssue {code:string;message:string;points:string[];severity:"error"|"warning";}
function shortest(routes:TravelEdge[],from:string,to:string):number|undefined{
 const dist=new Map<string,number>([[from,0]]),visited=new Set<string>();
 while(true){
  let node:string|undefined,best=Infinity;for(const [id,d] of dist)if(!visited.has(id)&&d<best){node=id;best=d;}
  if(node===undefined)return undefined;if(node===to)return best;visited.add(node);
  for(const r of routes)if(r.from===node&&best+r.minTicks<(dist.get(r.to)??Infinity))dist.set(r.to,best+r.minTicks);
 }
}
export function auditStoryGraph(graph:StoryGraph,chapterBody:(n:number)=>string|undefined,through:number):GraphIssue[]{
 const issues:GraphIssue[]=[],byActor=new Map<string,StoryPoint[]>(),pointMap=new Map(graph.points.map(p=>[p.id,p]));
 for(const p of graph.points){
  if(p.chapter>through||!chapterBody(p.chapter)?.includes(p.quote))issues.push({code:"evidence",message:"历史节点缺少有效原文："+p.title,points:[p.id],severity:"error"});
  if(p.place)for(const actor of p.actors){const a=byActor.get(actor)??[];a.push(p);byActor.set(actor,a);}
 }
 const cache=new Map<string,number|undefined>();
 for(const [actor,points] of byActor){
  points.sort((a,b)=>a.tick-b.tick||a.id.localeCompare(b.id));
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i];if(a.place===b.place)continue;
   const k=JSON.stringify([a.place,b.place]);if(!cache.has(k))cache.set(k,shortest(graph.routes,a.place!,b.place!));const min=cache.get(k);
   if(a.tick===b.tick||min!==undefined&&b.tick-a.tick<min)issues.push({code:"travel-time",message:actor+" 无法在所标注时间内从 "+a.place+" 到 "+b.place,points:[a.id,b.id],severity:"error"});
   else if(min===undefined)issues.push({code:"unknown-route",message:actor+" 的移动路径尚未定义",points:[a.id,b.id],severity:"warning"});
  }
 }
 for(const u of graph.knowledgeUses??[]){const at=pointMap.get(u.point)!;const known=graph.revelations.filter(r=>r.person===u.person&&r.fact===u.fact);if(!known.some(r=>pointMap.get(r.point)!.tick<=at.tick))issues.push({code:"knowledge-boundary",message:u.person+" 使用信息前缺少获知记录："+u.fact,points:[u.point,...known.map(r=>r.point)],severity:known.length?"error":"warning"});}
 for(const f of graph.foreshadows)if(!f.payoff&&f.dueChapter!==undefined&&through>=f.dueChapter)issues.push({code:"foreshadow-overdue",message:"待回收："+f.title,points:[f.setup],severity:"warning"});
 return issues;
}
export function storyContext(graph:StoryGraph,query:string,through:number){
 const points=graph.points.filter(p=>p.chapter<=through&&(p.chapter>through-3||[p.title,...p.actors,p.place??""].some(x=>x&&query.includes(x))));
 const ids=new Set(points.map(p=>p.id));
 // Include direct causes even when old, but never leak later narrative chapters.
 for(const p of points)for(const id of p.causes)if(graph.points.some(x=>x.id===id&&x.chapter<=through))ids.add(id);
 const visible=new Set(graph.points.filter(p=>p.chapter<=through).map(p=>p.id));
 return {points:graph.points.filter(p=>ids.has(p.id)),revelations:graph.revelations.filter(r=>ids.has(r.point)&&visible.has(r.sourcePoint)),knowledgeUses:(graph.knowledgeUses??[]).filter(r=>ids.has(r.point)),foreshadows:graph.foreshadows.filter(f=>visible.has(f.setup)&&(!f.payoff||!visible.has(f.payoff)||ids.has(f.setup))).map(f=>({...f,payoff:f.payoff&&visible.has(f.payoff)?f.payoff:undefined})),places:graph.places,routes:graph.routes};
}
export function narrativeAnalytics(graph:StoryGraph,chapters:{number:number;chars:number}[]){
 const actors=new Map<string,Set<number>>();
 for(const p of graph.points)for(const a of p.actors){const c=actors.get(a)??new Set<number>();c.add(p.chapter);actors.set(a,c);}
 return {chapters:chapters.length,characters:[...actors].map(([entity,nums])=>({entity,chapters:nums.size,lastSeen:Math.max(...nums)})).sort((a,b)=>b.chapters-a.chapters),chars:chapters.reduce((n,c)=>n+c.chars,0),unresolved:graph.foreshadows.filter(f=>!f.payoff).length,annotatedChapters:new Set(graph.points.map(p=>p.chapter)).size};
}
