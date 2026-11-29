import {test} from "node:test";
import assert from "node:assert/strict";
import {runLab,parseLabConfig} from "../src/lab.js";
import {InferenceError} from "../src/provider.js";
test("offline lab executes isolated assertions without a model",async()=>{
 const r=await runLab({config:{suites:["offline"],maxCalls:0,model:"",includeImportedSkill:false},mode:"offline",version:"test"});
 assert.equal(r.calls,0);assert.equal(r.cases.length,9);assert.deepEqual(r.cases.filter(c=>c.status!=="pass").map(c=>[c.id,c.detail]),[]);
});
test("lab enforces budget and stops on quota, persists progress",async()=>{
 let calls=0,updates=0;
 const r=await runLab({config:{suites:["connection","harness","memory"],maxCalls:20,model:"fixture",includeImportedSkill:false},mode:"mock",version:"test",provider:{async generate(){calls++;throw Error("HTTP 429");}},onUpdate:()=>updates++});
 assert.equal(calls,1);assert.equal(r.calls,1);assert.ok(r.cases.every(x=>x.status==="blocked"));assert.ok(updates>3);
 assert.throws(()=>parseLabConfig({suites:["connection"],maxCalls:0,model:"fixture",includeImportedSkill:false}),/budget/);
});
test("lab captures streaming and never exceeds selected benchmark budget",async()=>{
 let n=0;const r=await runLab({config:{suites:["connection","benchmark"],maxCalls:20,model:"fixture",includeImportedSkill:false},mode:"mock",version:"test",provider:{async generate(req){n++;req.onDelta?.("LAB_OK_731");return "LAB_OK_731";}}});
 assert.equal(r.cases[0].status,"pass");assert.equal(n,r.calls);assert.ok(n<=20);assert.equal(r.samples.length,3);
});

test("optional local embedding suite uses synthetic inputs with no OpenAI requests",async()=>{
 const r=await runLab({config:{suites:["embedding"],maxCalls:0,model:"",includeImportedSkill:false,embeddingModel:"fixture"},mode:"local",version:"test",embeddingProvider:{model:"fixture",async embed(texts){return texts.map(t=>t.includes("失物")||t.includes("钥匙")?[1,0]:[0,1]);}}});
 assert.equal(r.calls,0);assert.equal(r.cases[0].status,"pass");
});

test("failed live connection probe preserves provider diagnostics and blocks dependent calls",async()=>{
 let calls=0;
 const r=await runLab({config:{suites:["connection","harness","memory","recovery"],maxCalls:20,model:"fixture",includeImportedSkill:false},mode:"mock",version:"test",provider:{async generate(){calls++;throw new InferenceError("bad input",{phase:"http",httpStatus:400,code:"subscription_sharing_unsupported_capability",param:"input",requestId:"req_fixture"});}}});
 assert.equal(calls,1);assert.equal(r.cases[0].status,"fail");assert.ok(r.cases.slice(1).every(x=>x.status==="blocked"));assert.equal(r.requests[0].diagnostic?.param,"input");
});
test("recovery probe never mislabels initial inference failure as missing checkpoint",async()=>{
 const r=await runLab({config:{suites:["recovery"],maxCalls:20,model:"fixture",includeImportedSkill:false},mode:"mock",version:"test",provider:{async generate(){throw new InferenceError("bad input",{phase:"http",httpStatus:400,code:"invalid_request_error"});}}});
 assert.equal(r.cases[0].status,"fail");assert.match(r.cases[0].detail,/HTTP 400/);assert.equal(r.calls,1);
});
