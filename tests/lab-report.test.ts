import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,readdirSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {runLab} from "../src/lab.js";
import {inflateRawSync} from "node:zlib";
import {writeLabReport,zipReport} from "../src/lab-report.js";
test("report is checkpointed locally with usage and separated blind samples",async()=>{
 const dir=mkdtempSync(join(tmpdir(),"lab-report-"));
 try{
 const r=await runLab({config:{suites:["connection","benchmark"],maxCalls:20,model:"fixture",includeImportedSkill:false},mode:"mock",version:"test",providerFactory:usage=>({async generate(req){req.onDelta?.("LAB_OK_731");usage({inputTokens:3,outputTokens:2,totalTokens:5},req.usageTag);return "LAB_OK_731";}}),onUpdate:r=>writeLabReport(dir,r)});
 assert.equal(r.calls,4);assert.equal(r.requests[0].usage?.totalTokens,5);assert.equal(readdirSync(join(dir,"blind")).length,3);
 const report=JSON.parse(readFileSync(join(dir,"private","report.json"),"utf8"));assert.equal(report.status,"completed");assert.equal(report.samples[0].body,undefined);assert.equal(readFileSync(join(dir,"lab-report.zip")).readUInt32LE(0),0x04034b50);assert.ok(readFileSync(join(dir,"REPORT.md"),"utf8").includes("Reported tokens: 20"));
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test("ZIP bundle contains deflated report files with correct offsets",()=>{
 const bytes=Buffer.from("合成报告");const zip=zipReport([{name:"REPORT.md",bytes}]);
 const nameLen=zip.readUInt16LE(26),size=zip.readUInt32LE(18);assert.equal(zip.subarray(30,30+nameLen).toString(),"REPORT.md");
 assert.deepEqual(inflateRawSync(zip.subarray(30+nameLen,30+nameLen+size)),bytes);
 const end=zip.length-22;assert.equal(zip.readUInt32LE(end),0x06054b50);assert.equal(zip.readUInt16LE(end+10),1);
 assert.equal(zip.readUInt32LE(zip.readUInt32LE(end+16)),0x02014b50);
 assert.throws(()=>zipReport([{name:"../credentials",bytes}]),/path/);
});
