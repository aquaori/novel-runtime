import {test} from "node:test";
import assert from "node:assert/strict";
import {benchmarkTasks,runBenchmark,maxBenchCalls} from "../src/benchmark.js";
test("native benchmark is isolated and bounded; full requires imported Skill",async()=>{
 let calls=0;
 const provider={async generate(){calls++;return "测试正文";}};
 const saved:string[]=[];
 assert.equal(await runBenchmark(provider,benchmarkTasks[0],"native",[],(s)=>saved.push(s)),"测试正文");
 assert.equal(calls,1);assert.deepEqual(saved,["draft"]);assert.equal(maxBenchCalls("adaptive"),4);
 await assert.rejects(runBenchmark(provider,benchmarkTasks[0],"full",[],()=>{}),/Import/);
 assert.equal(calls,1);
 assert.ok(benchmarkTasks[1].prompt.includes("每两年"));
});
