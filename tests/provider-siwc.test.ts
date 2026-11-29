import {test} from "node:test";
import assert from "node:assert/strict";
import {InferenceError,ResponsesProvider} from "../src/provider.js";
test("SIWC request matches preview protocol and omits empty instructions",async()=>{
 const transport:typeof fetch=async (url,init)=>{
  assert.equal(url,"https://api.openai.com/v1/responses");
  assert.equal(init?.method,"POST");
  assert.deepEqual(JSON.parse(String(init?.body)),{model:"gpt-6.2-sol",input:[{role:"user",content:"probe"}],store:false,stream:true});
  return new Response('data: {"type":"response.output_text.delta","delta":"ok"}\n\ndata: {"type":"response.completed"}\n\n');
 };
 assert.equal(await new ResponsesProvider(async()=>"fixture","gpt-6.2-sol",transport).generate({instructions:"",context:"probe"}),"ok");
});
test("structured HTTP errors preserve status, code, parameter and request ID without bearer token",async()=>{
 const secret="SYNTHETIC_SECRET";
 const transport:typeof fetch=async()=>Response.json({error:{code:"subscription_sharing_unsupported_capability",param:"input",message:"Invalid input array. Bearer "+secret}},{status:400,headers:{"x-request-id":"req_fixture"}});
 await assert.rejects(new ResponsesProvider(async()=>secret,"fixture",transport).generate({instructions:"test",context:"probe"}),e=>{
  assert.ok(e instanceof InferenceError);
  assert.deepEqual(e.diagnostic,{phase:"http",httpStatus:400,requestId:"req_fixture",bodyShape:"error",code:"subscription_sharing_unsupported_capability",param:"input",detail:"Invalid input array. Bearer [redacted]"});
  assert.ok(!JSON.stringify(e.diagnostic).includes(secret));return true;
 });
});
test("direct admission and SSE quota errors keep distinct diagnostics",async()=>{
 const http:typeof fetch=async()=>Response.json({detail:"Direct routing unavailable"},{status:503});
 await assert.rejects(new ResponsesProvider(async()=>"fixture","fixture",http).generate({instructions:"",context:"probe"}),e=>e instanceof InferenceError&&e.diagnostic.httpStatus===503&&e.diagnostic.bodyShape==="detail");
 const stream:typeof fetch=async()=>new Response('data: {"type":"response.failed","response":{"error":{"code":"subscription_sharing_usage_limit_exceeded","message":"Usage limit exceeded"}}}\n\n',{headers:{"x-request-id":"req_stream"}});
 await assert.rejects(new ResponsesProvider(async()=>"fixture","fixture",stream).generate({instructions:"",context:"probe"}),e=>e instanceof InferenceError&&e.diagnostic.phase==="stream"&&e.diagnostic.code==="subscription_sharing_usage_limit_exceeded"&&e.diagnostic.requestId==="req_stream");
});
