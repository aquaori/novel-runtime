import {test} from "node:test";
import assert from "node:assert/strict";
import {Command} from "@langchain/langgraph";
import {MockProvider} from "../src/provider.js";
import {makeWorkflow} from "../src/workflow.js";
test("workflow requires explicit author approval",async()=>{
 const graph=makeWorkflow(new MockProvider("正文"));
 const config={configurable:{thread_id:"approval-test"}};
 const input={records:[],budget:1000,instructions:"write"};
 const first=await graph.invoke(input,config);
 assert.equal(first.draft,"正文");
 assert.notEqual(first.approved,true);
 const final=await graph.invoke(new Command({resume:true}),config);
 assert.equal(final.approved,true);
});
