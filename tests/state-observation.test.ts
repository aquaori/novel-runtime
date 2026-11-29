import {test} from "node:test";
import assert from "node:assert/strict";
import {unpackEvents,prepareCandidate} from "../src/chapter-pipeline.js";
import {NovelStore} from "../src/store.js";
import {auditCandidate} from "../src/audit.js";
import {projectNarrative,type NarrativeEvent} from "../src/narrative.js";
// Actual rc.2 synthetic Lab extraction from run 27222984, preserving all five emitted events and evidence spans.
const rows=[
 {entityId:"阿澄",field:"所在位置",previousValue:"自家门外",value:"自家屋内",quote:"等那道空当够走了，他才跨进去。",kind:"state"},
 {entityId:"阿澄家的门",field:"开合状态",previousValue:"关闭",value:"打开至可通行",quote:"起先只推开窄窄一道，他的手没离开门，又往里送了送。等那道空当够走了，他才跨进去。",kind:"state"},
 {entityId:"阿澄家的门",field:"开合状态",previousValue:"打开至可通行",value:"关闭",quote:"门合住的时候轻轻一响，那一声比方才的脚步声短，响完也就完了。",kind:"state"},
 {entityId:"阿澄",field:"姿势",previousValue:"步行",value:"坐下",quote:"他走过去坐下。",kind:"state"},
 {entityId:"阿澄",field:"双手姿势",previousValue:"掌根抵着膝盖",value:"手掌翻过来，放松地搁在腿上",quote:"他没低头去瞧，只把手掌轻轻翻过来，松松地搁在腿上。",kind:"state"}
];
const chapter={number:1,title:"返家",body:rows.map(r=>r.quote).join("\n")};
test("real Lab regression: first observations establish state; same chapter guards remain strict",()=>{
 const db=new NovelStore(":memory:");try{
 const events=unpackEvents(JSON.stringify(rows),chapter);assert.equal(events.length,5);assert.equal(events[0].previousValue,undefined);assert.equal(events[0].observedPreviousValue,"自家门外");assert.equal(events[2].previousValue,"打开至可通行");
 const c={chapter,events,expectedRevision:db.revision()};assert.ok(!auditCandidate(c,[]).some(f=>f.severity==="error"));db.saveDraft("current",c);db.commit("current",true);assert.equal(db.chapterCount(),1);
 }finally{db.close();}
});
test("known-state conflicts stay blocking; transient events cannot suppress protected state",async()=>{
 const prior:NarrativeEvent={id:"p",chapter:1,entityId:"阿澄",field:"所在位置",value:"码头",source:{chapterId:"1",quote:"码头"},status:"canonical"};
 const second={...chapter,number:2};const input=rows.map((r,i)=>({...r,persistence:i===0?"durable":"transient"}));
 const events=unpackEvents(JSON.stringify(input),second,[prior]);assert.equal(events.length,1);assert.equal(events[0].previousValue,"码头");assert.equal(events[0].observedPreviousValue,"自家门外");assert.throws(()=>projectNarrative([prior,...events.map(e=>({...e,status:"canonical" as const}))]),/Observed state conflict/);
 const rules=[{id:"door",type:"enum" as const,entity:"阿澄家的门",field:"开合状态",values:["关闭","打开至可通行"]}];
 assert.equal(unpackEvents(JSON.stringify(input),second,[prior],rules).length,3);
 const c=await prepareCandidate({async generate(req){assert.ok(req.context.includes("confirmedState")&&req.context.includes("码头"));return "[]";}},second,0,"",[prior],rules);assert.deepEqual(c.events,[]);
});
