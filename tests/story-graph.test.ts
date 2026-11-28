import {test} from "node:test";
import assert from "node:assert/strict";
import {parseStoryGraph,auditStoryGraph,storyContext} from "../src/story-graph.js";
import {NovelStore} from "../src/store.js";
const fixture={places:[{id:"A",title:"城"},{id:"B",title:"港"}],routes:[{from:"A",to:"B",minTicks:10}],points:[{id:"a",title:"出发",chapter:1,tick:10,place:"A",actors:["许舟"],causes:[],quote:"出发"},{id:"b",title:"抵达",chapter:2,tick:15,place:"B",actors:["许舟"],causes:["a"],quote:"抵达"}],revelations:[],foreshadows:[{id:"f",title:"秘密",setup:"a",dueChapter:2}]};
test("time uses diegetic ticks, routes and grounded evidence; deadline is a warning",()=>{
 const graph=parseStoryGraph(fixture);const problems=auditStoryGraph(graph,n=>n===1?"出发":"抵达",2);
 assert.ok(problems.some(i=>i.code==="travel-time"));assert.ok(problems.some(i=>i.code==="foreshadow-overdue"));
 assert.equal(storyContext(graph,"许舟",1).points.length,1);
 assert.throws(()=>parseStoryGraph({...fixture,points:[{...fixture.points[0],causes:["b"]},fixture.points[1]]}),/causal/);
});
test("graph refuses invalid evidence and persists approved valid annotations",()=>{
 const db=new NovelStore(":memory:");try{
 db.importChapters([{title:"一",body:"出发"},{title:"二",body:"抵达"}],true);
 assert.throws(()=>db.setStoryGraph(fixture,db.revision(),true),/无法/);
 const valid={...fixture,points:[fixture.points[0],{...fixture.points[1],tick:21}]};
 assert.throws(()=>db.setStoryGraph(valid,db.revision(),false),/approval/);
 db.setStoryGraph(valid,db.revision(),true);assert.equal(db.storyGraph().points.length,2);
 }finally{db.close();}
});
