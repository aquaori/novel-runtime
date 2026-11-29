import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore} from "../src/store.js";
import {runCopilot,initializeProject} from "../src/copilot.js";
test("Copilot reads bounded tools and proposes but never writes canon until approved",async()=>{
 const db=new NovelStore(":memory:");
 try{
 db.putDocument("world","设定","城墙存在",true);
 let n=0;const change={kind:"knowledge",documents:[{id:"world",title:"设定",body:"城墙坍塌",required:true,status:"canonical",category:"world",effectiveChapter:0}]};
 const result=await runCopilot(db,{async generate(req){if(++n===1)return JSON.stringify({type:"tool",name:"search_knowledge",args:{query:"城墙"}});assert.ok(req.context.includes("城墙存在"));return JSON.stringify({type:"answer",reply:"建议调整设定",proposal:{description:"变化",change}});}},"讨论城墙");
 assert.equal(db.document("world")?.body,"城墙存在");assert.equal(result.trace.length,1);
 assert.throws(()=>db.applyProposal(result.proposal!.id,false),/approval/);
 db.applyProposal(result.proposal!.id,true);assert.equal(db.document("world")?.body,"城墙坍塌");assert.throws(()=>db.applyProposal(result.proposal!.id,true),/pending/);
 assert.equal(db.copilotMessages().length,2);
 const proposal=await initializeProject(db,{async generate(){return JSON.stringify({change,description:"test"});}},["world"]);
 db.putDocument("other","其他","内容");assert.throws(()=>db.applyProposal(proposal.id,true),/Stale/);
 }finally{db.close();}
});
test("unknown model tool does not execute and bounded loop terminates",async()=>{
 const db=new NovelStore(":memory:");let calls=0;
 try{await assert.rejects(runCopilot(db,{async generate(){calls++;return '{"type":"tool","name":"delete_all","args":{}}';}},"test",2),/budget/);assert.equal(calls,2);}finally{db.close();}
});
