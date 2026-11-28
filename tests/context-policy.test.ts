import {test} from "node:test";
import assert from "node:assert/strict";
import {compileContext,estimateTokens,type ContextRecord} from "../src/context.js";
import {contextPolicy} from "../src/adaptive.js";
import {NovelStore} from "../src/store.js";
import {assembleChapterRecords} from "../src/production.js";
import {defaultConfig} from "../src/project-config.js";
test("policy reserves state lane, does not discard required canon",()=>{
 const records:ContextRecord[]=[{id:"rule",source:"r",text:"规则",required:true,score:0,layer:"rules"},{id:"state",source:"s",text:"角色状态",required:false,score:1,layer:"state"},...Array.from({length:20},(_,i)=>({id:"h"+i,source:"h",text:"过去内容".repeat(15),required:false,score:100,layer:"history" as const}))];
 const standard=compileContext(records,4000,600,contextPolicy("standard"));
 const quick=compileContext(records,4000,600,contextPolicy("quick"));
 assert.ok(standard.included.includes("state")&&standard.included.includes("rule"));assert.ok(quick.estimatedTokens<=standard.estimatedTokens);assert.ok(standard.trace.some(t=>t.reason.includes("layer-reserve")));assert.ok(estimateTokens(standard.text)<=600);
});
test("preview and generation share assembly including rules and structured outline",()=>{
 const db=new NovelStore(":memory:");try{
 db.setPlan([{id:"book",parent:null,level:"book",title:"书",goal:"隐藏真相",start:1,end:500,dependsOn:[],status:"planned"}],0,true);
 const r=assembleChapterRecords(db,"","写",defaultConfig);assert.ok(r.some(x=>x.id==="runtime-outline"));assert.ok(r.some(x=>x.id==="runtime-project-config"));
 }finally{db.close();}
});
