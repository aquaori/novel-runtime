import {test} from "node:test";
import assert from "node:assert/strict";
import {runLab,parseLabConfig,labMaxCalls} from "../src/lab.js";
import {importPreviousLab,zipReport} from "../src/lab-report.js";
const id="27222984-1bfc-480c-8196-25a08c474017";
test("historical ZIP imports only known case metadata and identifies unrun cases",()=>{
 const raw={format:"novel-runtime/lab-v1",id,version:"1.0.0-rc.2",model:"fixture",mode:"live",config:{suites:["harness","connection"]},cases:[{id:"live-stream",status:"pass",calls:1},{id:"live-harness",status:"fail",detail:"blocking consistency findings",data:{secret:"never return"},calls:6}]};
 const bytes=Buffer.from(JSON.stringify(raw)),zip=zipReport([{name:"private/report.json",bytes}]);
 const r=importPreviousLab(zip);assert.deepEqual(r,importPreviousLab(bytes));assert.deepEqual(r.cases.map(c=>[c.id,c.status]),[["live-stream","pass"],["live-harness","fail"],["live-targeted-edit","unrun"]]);assert.ok(!JSON.stringify(r).includes("never return"));
 const corrupt=Buffer.from(zip);corrupt[30+"private/report.json".length+5]^=255;assert.throws(()=>importPreviousLab(corrupt));
 assert.throws(()=>importPreviousLab(zipReport([{name:"REPORT.md",bytes}])),/no private/);
});
test("single selected case skips its siblings and preserves source run",async()=>{
 let calls=0;
 const config={suites:["harness"] as const,caseIds:["live-targeted-edit"],sourceRunId:id,maxCalls:20,model:"fixture",includeImportedSkill:false};
 const r=await runLab({config:{...config,suites:[...config.suites]},mode:"mock",version:"test",provider:{async generate(req){calls++;const input=JSON.parse(req.context);return JSON.stringify([{quote:input.selection,replacement:"屋里静悄悄的。"}]);}}});
 assert.equal(calls,1);assert.equal(r.cases.length,1);assert.equal(r.cases[0].id,"live-targeted-edit");assert.equal(r.cases[0].status,"pass");assert.equal(r.config.sourceRunId,id);assert.equal(labMaxCalls(["harness"],["live-harness"]),6);
 assert.throws(()=>parseLabConfig({...config,caseIds:["offline-retrieval"]}),/case IDs/);
});
