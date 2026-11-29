import {test} from "node:test";
import assert from "node:assert/strict";
import {createAttempt,authorizeUrl,validateCallback,listModels,makeHostId} from "../src/siwc.js";
test("official loopback PKCE request and callback state",()=>{
 const a=createAttempt("http://127.0.0.1:14880/auth/callback",makeHostId());
 const url=new URL(authorizeUrl(a));assert.equal(url.hostname,"auth.openai.com");
 assert.equal(url.searchParams.get("code_challenge_method"),"S256");
 assert.equal(url.searchParams.get("client_id"),"dynamic_agent_client");
 assert.throws(()=>validateCallback(a,new URL(a.redirectUri+"?state=bad&code=x&client_id=oaiapp_test")),/rejected/);
 assert.deepEqual(validateCallback(a,new URL(a.redirectUri+"?state="+a.state+"&code=x&client_id=oaiapp_test")),{code:"x",clientId:"oaiapp_test"});
});
test("model discovery respects account catalog visibility",async()=>{
 const fetcher:typeof fetch=async()=>Response.json({models:[{slug:"a",display_name:"A",visibility:"list"},{slug:"b",display_name:"B",visibility:"hidden"}]});
 assert.deepEqual(await listModels("fake",fetcher),[{slug:"a",name:"A"}]);
});
