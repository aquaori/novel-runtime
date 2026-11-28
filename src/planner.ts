export const levels=["book","volume","arc","chapter","scene"] as const;
export type PlanLevel=typeof levels[number];
export interface PlanNode {id:string;parent:string|null;level:PlanLevel;title:string;goal:string;start:number;end:number;dependsOn:string[];status:"planned"|"completed"|"abandoned";}
export function parsePlan(raw:unknown):PlanNode[]{
 if(!Array.isArray(raw)||raw.length>10000)throw Error("Invalid plan");
 const ids=new Set<string>();const bounded=(v:unknown,n:number)=>typeof v==="string"&&v.trim().length>0&&v.length<=n;
 const nodes:PlanNode[]=raw.map(x=>{
  if(!x||typeof x!=="object"||!bounded(x.id,100)||ids.has(x.id)||!levels.includes(x.level)||!bounded(x.title,500)||typeof x.goal!=="string"||x.goal.length>20000||!Number.isSafeInteger(x.start)||!Number.isSafeInteger(x.end)||x.start<1||x.end<x.start||x.end>100000||!Array.isArray(x.dependsOn)||x.dependsOn.length>100||!x.dependsOn.every((d:unknown)=>bounded(d,100))||!["planned","completed","abandoned"].includes(x.status)||(x.parent!==null&&!bounded(x.parent,100)))throw Error("Invalid outline node");
  if((x.level==="chapter"||x.level==="scene")&&x.start!==x.end)throw Error("Chapter and scene must cover one chapter");
  ids.add(x.id);
  return {id:x.id,parent:x.parent,level:x.level,title:x.title,goal:x.goal,start:x.start,end:x.end,dependsOn:[...new Set<string>(x.dependsOn)],status:x.status};
 });
 const by=new Map(nodes.map(n=>[n.id,n]));
 if(nodes.filter(n=>n.level==="book").length>1)throw Error("Only one book root");
 for(const n of nodes){
  const parent=n.parent===null?undefined:by.get(n.parent);
  if(n.level==="book"?n.parent!==null:!parent||levels.indexOf(parent.level)!==levels.indexOf(n.level)-1||n.start<parent.start||n.end>parent.end)throw Error("Invalid outline parent/range: "+n.id);
  for(const d of n.dependsOn){const dep=by.get(d);if(!dep||dep.id===n.id||dep.start>n.start)throw Error("Invalid outline dependency: "+n.id);}
 }
 const siblingGroups=new Map<string,PlanNode[]>();
 for(const n of nodes)if(n.level!=="scene"&&n.status!=="abandoned"){const k=JSON.stringify([n.parent,n.level]);const g=siblingGroups.get(k)??[];g.push(n);siblingGroups.set(k,g);}
 for(const g of siblingGroups.values()){g.sort((a,b)=>a.start-b.start);for(let i=1;i<g.length;i++)if(g[i].start<=g[i-1].end)throw Error("Overlapping sibling ranges");}
 // Topological validation, iterative to avoid stack overflow on a large imported outline.
 const remaining=new Map(nodes.map(n=>[n.id,n.dependsOn.length])),children=new Map<string,string[]>();
 for(const n of nodes)for(const d of n.dependsOn){const a=children.get(d)??[];a.push(n.id);children.set(d,a);}
 const queue=nodes.filter(n=>!n.dependsOn.length).map(n=>n.id);let count=0;
 while(queue.length){const id=queue.pop()!;count++;for(const child of children.get(id)??[]){const left=remaining.get(child)!-1;remaining.set(child,left);if(!left)queue.push(child);}}
 if(count!==nodes.length)throw Error("Outline dependency cycle");
 return nodes;
}
export function currentPlan(nodes:PlanNode[],chapter:number){
 return nodes.filter(n=>n.status!=="abandoned"&&n.start<=chapter&&n.end>=chapter).sort((a,b)=>levels.indexOf(a.level)-levels.indexOf(b.level)||a.start-b.start);
}
export function planImpact(before:PlanNode[],after:PlanNode[],written:number){
 const old=new Map(before.map(n=>[n.id,n])),next=new Map(after.map(n=>[n.id,n]));
 const changed=new Set([...new Set([...old.keys(),...next.keys()])].filter(id=>JSON.stringify(old.get(id))!==JSON.stringify(next.get(id))));
 const parents=new Set([...before,...after].filter(n=>n.level==="scene").map(n=>n.parent));
 for(const parent of parents){const a=before.filter(n=>n.level==="scene"&&n.parent===parent).map(n=>n.id),b=after.filter(n=>n.level==="scene"&&n.parent===parent).map(n=>n.id);if(JSON.stringify(a)!==JSON.stringify(b))for(const id of [...a,...b])changed.add(id);}
 const affected=new Set(changed);let grew=true;
 while(grew){grew=false;for(const n of [...before,...after])if(!affected.has(n.id)&&(n.parent&&affected.has(n.parent)||n.dependsOn.some(d=>affected.has(d)))){affected.add(n.id);grew=true;}}
 const ranges=[...affected].flatMap(id=>[old.get(id),next.get(id)].filter((n):n is PlanNode=>!!n)).map(n=>({start:n.start,end:n.end}));
 const writtenRanges=ranges.filter(r=>r.start<=written).map(r=>({start:r.start,end:Math.min(r.end,written)}));
 return {changed:[...changed],affected:[...affected],writtenRanges};
}

export function reorderScene(nodes:PlanNode[],source:string,target:string){
 if(source===target)return nodes;
 const a=nodes.find(x=>x.id===source),b=nodes.find(x=>x.id===target);
 if(!a||!b||a.level!=="scene"||b.level!=="scene"||a.parent!==b.parent)throw Error("Only scenes of the same chapter can be reordered");
 const result=nodes.filter(x=>x.id!==source);result.splice(result.findIndex(x=>x.id===target),0,a);return result;
}
export function planDiagnostics(nodes:PlanNode[],written:number){
 const by=new Map(nodes.map(n=>[n.id,n]));
 return nodes.filter(n=>n.status!=="abandoned").flatMap(n=>{
  const issues:string[]=[];
  if(n.status==="completed"&&n.end>written)issues.push("标记完成但部分章节尚未写入");
  if(n.status==="planned"&&n.end<=written)issues.push("已越过规划区间，需作者核对完成情况");
  for(const d of n.dependsOn)if(by.get(d)?.status!=="completed"&&n.start<=written)issues.push("前置规划未标记完成："+(by.get(d)?.title??d));
  return issues.map(message=>({id:n.id,title:n.title,message}));
 });
}
