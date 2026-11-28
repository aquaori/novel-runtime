import {test} from "node:test";
import assert from "node:assert/strict";
import {reorderScene,currentPlan,planDiagnostics,type PlanNode} from "../src/planner.js";
test("scene ordering is retained in compiled outline, diagnostics distinguish progress from prose proof",()=>{
 const a:PlanNode={id:"z",parent:"chapter",level:"scene",title:"first",start:1,end:1,status:"planned",goal:"",dependsOn:[]};
 const b={...a,id:"a",title:"second"};
 assert.deepEqual(currentPlan([a,b],1).map(n=>n.id),["z","a"]);
 assert.deepEqual(reorderScene([a,b],"a","z").map(n=>n.id),["a","z"]);
 assert.ok(planDiagnostics([a],1).length);
 assert.throws(()=>reorderScene([a,{...b,parent:"other"}],"a","z"),/same chapter/);
});
