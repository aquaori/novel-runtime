import {test} from "node:test";
import assert from "node:assert/strict";
import {compileContext} from "../src/context.js";
import {projectNarrative, type NarrativeEvent} from "../src/narrative.js";
import {ResponsesProvider} from "../src/provider.js";
test("required context is never silently truncated",()=>{
 const r={id:"a",source:"chapter-1",text:"设定",required:true,score:0};
 assert.throws(()=>compileContext([r],1),/Required/);
 assert.deepEqual(compileContext([r,{...r,id:"b",required:false,text:"x".repeat(500)}],100).omitted,["b"]);
});
test("draft events do not contaminate canon; historical replay",()=>{
 const a:NarrativeEvent={id:"a",chapter:1,entityId:"hero",field:"place",value:"home",source:{chapterId:"1",quote:"回家"},status:"canonical"};
 const b:NarrativeEvent={...a,id:"b",chapter:2,value:"city",status:"draft"};
 const c:NarrativeEvent={...a,id:"c",chapter:3,value:"port"};
 assert.equal(projectNarrative([a,b,c],2).get("hero")?.get("place"),"home");
 assert.equal(projectNarrative([a,b,c]).get("hero")?.get("place"),"port");
 assert.throws(()=>projectNarrative([a,a]),/Invalid event/);
});
test("Responses provider parses split UTF-8 SSE frames",async()=>{
 const bytes=new TextEncoder().encode('data: {"type":"response.output_text.delta","delta":"小说"}\n\ndata: {"type":"response.completed"}\n\n');
 const transport:typeof fetch=async()=>new Response(new ReadableStream({start(c){for(const b of bytes)c.enqueue(Uint8Array.of(b));c.close();}}));
 assert.equal(await new ResponsesProvider(async()=>"mock","mock",transport).generate({instructions:"",context:""}),"小说");
});
test("Responses provider refuses partial result",async()=>{
 const transport:typeof fetch=async()=>new Response('data: {"type":"response.output_text.delta","delta":"partial"}\n\n');
 await assert.rejects(new ResponsesProvider(async()=>"mock","mock",transport).generate({instructions:"",context:""}),/Incomplete/);
});
