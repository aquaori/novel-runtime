import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore} from "../src/store.js";
import {proposeGraph} from "../src/graph-extraction.js";
import {auditStoryGraph,parseStoryGraph} from "../src/story-graph.js";
test("knowledge use before explicit acquisition fails; missing record warns",()=>{
 const graph=parseStoryGraph({points:[{id:"use",title:"使用",chapter:1,tick:1,actors:["甲"],causes:[],quote:"使用"},{id:"learn",title:"获知",chapter:2,tick:2,actors:["甲"],causes:[],quote:"获知"}],revelations:[{id:"r",person:"甲",fact:"秘密",point:"learn",sourcePoint:"learn"}],knowledgeUses:[{id:"u",person:"甲",fact:"秘密",point:"use"}]});
 assert.ok(auditStoryGraph(graph,n=>n===1?"使用":"获知",2).some(x=>x.code==="knowledge-boundary"&&x.severity==="error"));
 assert.ok(auditStoryGraph({...graph,revelations:[]},n=>n===1?"使用":"获知",2).some(x=>x.code==="knowledge-boundary"&&x.severity==="warning"));
});
test("model graph extraction is evidence checked and approval gated",async()=>{
 const db=new NovelStore(":memory:");try{db.importChapters([{title:"一",body:"他出发"}],true);
 const provider={async generate(){return JSON.stringify({points:[{id:"p",title:"出发",chapter:1,tick:1,actors:[],causes:[],quote:"出发"}]});}};
 const p=await proposeGraph(db,provider,1,1);assert.equal(db.storyGraph().points.length,0);db.applyProposal(p.id,true);assert.equal(db.storyGraph().points.length,1);
 await assert.rejects(proposeGraph(db,provider,1,1),/Duplicate/);
 }finally{db.close();}
});
