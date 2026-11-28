import { createHash,randomBytes,randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { createRemoteJWKSet,jwtVerify } from "jose";
const ISSUER="https://auth.openai.com", RESOURCE="https://api.openai.com/v1";
const TOKEN=ISSUER+"/api/accounts/oauth/token";
const SCOPE="openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
export interface Session {clientId:string;subject:string;email?:string;idToken:string;accessToken:string;refreshToken:string;scopes:string[];expiresAt:number;}
export type Registration=Pick<Session,"clientId"|"subject"|"email"> & {idToken?:string};
export interface LoginAttempt {state:string;nonce:string;verifier:string;redirectUri:string;hostId:string;previous?:Registration;}
export function makeHostId(){return "urn:uuid:"+randomUUID();}
export function createAttempt(redirectUri:string,hostId:string,previous?:Registration):LoginAttempt{
 const u=new URL(redirectUri);
 if(u.protocol!=="http:"||u.hostname!=="127.0.0.1"||u.pathname!=="/auth/callback"||!u.port||u.search||u.hash)throw new Error("Invalid loopback URI");
 const rand=()=>randomBytes(32).toString("base64url");
 return {state:rand(),nonce:rand(),verifier:rand(),redirectUri,hostId,previous};
}
export function authorizeUrl(a:LoginAttempt){
 const u=new URL(ISSUER+"/api/accounts/authorize");
 u.search=new URLSearchParams({client_id:a.previous?.clientId??"dynamic_agent_client",ext_agent_host_id:a.hostId,response_type:"code",redirect_uri:a.redirectUri,scope:SCOPE,resource:RESOURCE,state:a.state,nonce:a.nonce,code_challenge_method:"S256",code_challenge:createHash("sha256").update(a.verifier).digest("base64url")}).toString();
 if(a.previous){if(a.previous.idToken)u.searchParams.set("id_token_hint",a.previous.idToken);if(a.previous.email)u.searchParams.set("login_hint",a.previous.email);}else{u.searchParams.set("agent_name_hint","Novel Runtime");}
 return u.toString();
}
export function validateCallback(a:LoginAttempt,url:URL){
 if(url.origin+url.pathname!==a.redirectUri||url.searchParams.get("state")!==a.state||url.searchParams.has("error"))throw new Error("Sign-in callback rejected");
 const code=url.searchParams.get("code");
 const clientId=url.searchParams.get("client_id")??a.previous?.clientId;
 if(!code||!clientId||!clientId.startsWith("oaiapp_")||(a.previous&&clientId!==a.previous.clientId))throw new Error("Missing or mismatched client ID");
 return {code,clientId};
}
async function tokenRequest(params:Record<string,string>,transport:typeof fetch){
 const r=await transport(TOKEN,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({...params,resource:RESOURCE}),signal:AbortSignal.timeout(30000),redirect:"error"});
 if(!r.ok)throw new Error("Authorization failed (HTTP "+r.status+")");
 return await r.json() as Record<string,unknown>;
}
function readTokens(raw:Record<string,unknown>,prior?:Session){
 const scopes=typeof raw.scope==="string"?raw.scope.split(/\s+/):prior?.scopes??[];
 const accessToken=raw.access_token,refreshToken=raw.refresh_token??prior?.refreshToken,expires=raw.expires_in;
 if(typeof accessToken!=="string"||!accessToken||typeof refreshToken!=="string"||!refreshToken||typeof expires!=="number"||!Number.isFinite(expires)||expires<=0||!scopes.includes("chatgpt.tokens.use.direct")||!scopes.includes("resource.invoke"))throw new Error("ChatGPT plan permission or valid token missing");
 return {accessToken,refreshToken,scopes,expiresAt:Date.now()+expires*1000};
}
const keys=createRemoteJWKSet(new URL(ISSUER+"/.well-known/jwks.json"));
export async function exchange(a:LoginAttempt,callback:URL,transport:typeof fetch=fetch){
 const {code,clientId}=validateCallback(a,callback);
 const raw=await tokenRequest({grant_type:"authorization_code",client_id:clientId,code,code_verifier:a.verifier,redirect_uri:a.redirectUri},transport);
 if(typeof raw.id_token!=="string")throw new Error("Identity token missing");
 const {payload}=await jwtVerify(raw.id_token,keys,{issuer:ISSUER,audience:clientId,requiredClaims:["sub","exp","nonce"]});
 if(payload.nonce!==a.nonce||!payload.sub||(a.previous&&payload.sub!==a.previous.subject))throw new Error("Identity verification failed");
 return {clientId,subject:payload.sub,email:typeof payload.email==="string"?payload.email:undefined,idToken:raw.id_token,...readTokens(raw)} satisfies Session;
}
export async function refresh(session:Session,transport:typeof fetch=fetch):Promise<Session>{
 const raw=await tokenRequest({grant_type:"refresh_token",client_id:session.clientId,refresh_token:session.refreshToken},transport);
 // Keep the previously validated identity token as a reauthorization hint.
 return {...session,...readTokens(raw,session)};
}
export async function listModels(token:string,transport:typeof fetch=fetch){
 const r=await transport(RESOURCE+"/models",{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(30000),redirect:"error"});
 if(!r.ok)throw new Error("Model discovery failed (HTTP "+r.status+")");
 const data=await r.json() as {models?:{slug?:unknown;display_name?:unknown;visibility?:unknown}[]};
 if(!Array.isArray(data.models))throw new Error("Invalid model catalog");
 return data.models.filter(m=>m.visibility==="list"&&typeof m.slug==="string"&&typeof m.display_name==="string").map(m=>({slug:String(m.slug),name:String(m.display_name)}));
}
export async function signIn(hostId:string,openBrowser:(url:string)=>Promise<unknown>,previous?:Registration):Promise<Session>{
 let attempt:LoginAttempt|undefined;
 let timer:ReturnType<typeof setTimeout>|undefined;
 const server=createServer();
 try{
  await new Promise<void>((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
  const addr=server.address();if(!addr||typeof addr==="string")throw new Error("Callback listener failed");
  attempt=createAttempt("http://127.0.0.1:"+addr.port+"/auth/callback",hostId,previous);
  const a=attempt;
  const result=new Promise<URL>((resolve,reject)=>{
   timer=setTimeout(()=>reject(new Error("Sign-in timed out")),300000);
   let consumed=false;
   server.on("request",(req,res)=>{
    res.setHeader("Cache-Control","no-store");res.setHeader("Content-Type","text/plain; charset=utf-8");
    const u=new URL(req.url??"/",a.redirectUri);
    if(req.method!=="GET"||u.pathname!=="/auth/callback"||u.searchParams.get("state")!==a.state||consumed){res.statusCode=400;res.end("Invalid callback.");return;}
    consumed=true;
    res.end("Authorization received. Return to Novel Runtime.");
    resolve(u);
   });
  });
  // Install handler before opening browser and consume rejection if opening fails.
  result.catch(()=>{});
  await openBrowser(authorizeUrl(a));
  return await exchange(a,await result);
 }finally{if(timer)clearTimeout(timer);server.closeAllConnections();server.close();}
}

export async function revoke(session:Session,transport:typeof fetch=fetch):Promise<boolean>{
 try{
  const discovery=await transport(ISSUER+"/.well-known/openid-configuration",{signal:AbortSignal.timeout(15000),redirect:"error"});
  if(!discovery.ok)return false;
  const meta=await discovery.json() as {issuer?:string;revocation_endpoint?:string};
  if(meta.issuer!==ISSUER||typeof meta.revocation_endpoint!=="string")return false;
  const u=new URL(meta.revocation_endpoint);
  if(u.origin!==ISSUER||u.username||u.password)return false;
  for(let i=0;i<2;i++){
   try{
    const result=await transport(u,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({token:session.refreshToken,token_type_hint:"refresh_token",client_id:session.clientId}),redirect:"error",signal:AbortSignal.timeout(15000)});
    if(result.ok)return true;if(result.status<500)return false;
   }catch{}
   if(i===0)await new Promise(r=>setTimeout(r,300));
  }
 }catch{}
 return false;
}
