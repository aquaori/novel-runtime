import {test} from "node:test";
import assert from "node:assert/strict";
import {parsePlan,planImpact,currentPlan,type PlanNode} from "../src/planner.js";
import {NovelStore} from "../src/store.js";
const root:PlanNode={id:"book",parent:null,level:"book",title:"书",goal:"主线",start:1,end:500,status:"planned",dependsOn:[]};
const volume:PlanNode={...root,id:"v",parent:"book",level:"volume",title:"卷",end:100};
const arc:PlanNode={...volume,id:"a",parent:"v",level:"arc",end:10};
test("hierarchy, ranges, dependency checks and affected written chapters",()=>{
 const plan=parsePlan([root,volume,arc]);
 assert.equal(currentPlan(plan,3).length,3);
 assert.throws(()=>parsePlan([root,volume,{...arc,start:101,end:105}]),/range/);
 assert.throws(()=>parsePlan([root,volume,{...arc,dependsOn:["v"]},{...volume,id:"v2",start:1,end:1}]),/Overlapping/);
 assert.throws(()=>parsePlan([{...root,dependsOn:["v"]},{...volume,dependsOn:["book"]}]),/cycle/);
 const impact=planImpact(plan,[root,{...volume,goal:"changed"},arc],15);
 assert.ok(impact.affected.includes("a"));assert.ok(impact.writtenRanges.some(r=>r.end===15));
});
test("outline requires author approval, CAS and preserves previous version",()=>{
 const db=new NovelStore(":memory:");
 try{assert.throws(()=>db.setPlan([root],0,false),/approval/);db.setPlan([root],0,true);assert.throws(()=>db.setPlan([],0,true),/Stale/);db.setPlan([root,volume],db.revision(),true);assert.equal(db.planVersions()[0].nodes.length,1);}finally{db.close();}
});
