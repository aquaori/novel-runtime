import {test} from "node:test";
import assert from "node:assert/strict";
import {activate,clearActive} from "../src/accounts.js";
import {revoke,type Session} from "../src/siwc.js";
const s:Session={clientId:"oaiapp_test",subject:"test",email:"example@example.test",idToken:"fake",accessToken:"fake",refreshToken:"fake",scopes:[],expiresAt:0};
test("account registrations retain identity without retaining revoked tokens",()=>{
 const v=activate({profiles:[]},s);
 assert.throws(()=>activate(v,{...s,subject:"another"}),/identity mismatch/);
 const next=clearActive(v);
 assert.equal(next.activeId,undefined);assert.equal(next.profiles[0].session,undefined);assert.equal(next.profiles[0].registration.idToken,undefined);assert.equal(next.profiles[0].registration.clientId,s.clientId);
});
test("revocation rejects untrusted discovery endpoint",async()=>{
 let calls=0;
 const transport:typeof fetch=async()=>{calls++;return Response.json({issuer:"https://auth.openai.com",revocation_endpoint:"https://other.example/revoke"});};
 assert.equal(await revoke(s,transport),false);assert.equal(calls,1);
});
