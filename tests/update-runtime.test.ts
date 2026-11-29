import {test} from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,sign} from "node:crypto";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {UpdateRuntime,type UpdatePorts} from "../src/update-runtime.js";
import {manifestDigest,type UpdateStatus} from "../src/update-policy.js";
function fixture(){
 const dir=mkdtempSync(join(tmpdir(),"nr-updater-")),installer=Buffer.from("signed installer"),v="1.0.0-rc.5",name="Novel-Runtime-Setup-"+v+".exe",path=join(dir,name);
 writeFileSync(path,installer);
 const {publicKey,privateKey}=generateKeyPairSync("ed25519"),key=publicKey.export({type:"spki",format:"pem"}).toString(),yaml=Buffer.from("test yaml");
 const manifest={schema:1,repository:"aquaori/novel-runtime",version:v,channel:"preview",file:name,size:installer.length,sha512:manifestDigest(installer),metadataSha512:manifestDigest(yaml)},bytes=Buffer.from(JSON.stringify(manifest)),sig=sign(null,bytes,privateKey);
 const trace:string[]=[],states:UpdateStatus[]=[];let failRead=false,failDownload=false;
 const io:UpdatePorts={async read(url){if(failRead)throw Error("network unavailable");if(url.includes("api.github.com"))return Buffer.from(JSON.stringify([{tag_name:"v"+v,draft:false,prerelease:true}]));if(url.endsWith(".json"))return bytes;if(url.endsWith(".sig"))return sig;return yaml;},async checkMetadata(base,oldBase){assert.ok(base.endsWith("/v"+v+"/"));assert.ok(oldBase.endsWith("/v1.0.0-rc.4/"));return {version:v,files:[{url:name,sha512:manifest.sha512,size:manifest.size}]};},async download(){trace.push("download");if(failDownload)throw Error("network unavailable");return [path];},install(){trace.push("install");},saveChannel(c){trace.push(c);},notify(s){states.push(s);},unlock(){trace.push("unlock");}};
 const u=new UpdateRuntime("1.0.0-rc.4","preview",key,io);
 return {u,trace,states,io,path,installer,key,offline:()=>{failRead=true;},failDownload:()=>{failDownload=true;},cleanup:()=>rmSync(dir,{recursive:true,force:true})};
}
test("explicit download and install only after verified backup, with progress and no automatic install",async()=>{
 const f=fixture();try{
 assert.equal((await f.u.check()).phase,"available");assert.deepEqual(f.trace,[]);
 await assert.rejects(f.u.install(async()=>undefined),/No verified/);
 assert.equal((await f.u.download()).phase,"ready");assert.deepEqual(f.trace,["download"]);
 await f.u.install(async()=>{f.trace.push("backup");return "/backup";});
 assert.deepEqual(f.trace,["download","backup","install"]);assert.equal(f.u.get().phase,"installing");
 }finally{f.cleanup();}
});
test("network failure and tampered cached file fail closed; no install",async()=>{
 const f=fixture();try{
 await f.u.check();await f.u.download();writeFileSync(f.path,Buffer.alloc(f.installer.length));
 const r=await f.u.install(async()=>{throw Error("must not reach backup");});assert.equal(r.phase,"error");assert.match(r.message??"",/integrity/);assert.ok(!f.trace.includes("install"));
 f.offline();assert.equal((await f.u.check()).phase,"error");
 }finally{f.cleanup();}
});
test("download interruption, absent key, channel and backup failure",async()=>{
 const f=fixture();try{
 const disabled=new UpdateRuntime("1.0.0-rc.4","preview","",f.io);assert.equal((await disabled.check()).phase,"disabled");
 assert.equal((await f.u.channel("stable")).phase,"current");assert.equal((await f.u.channel("preview")).phase,"available");
 f.failDownload();assert.equal((await f.u.download()).phase,"error");
 const g=fixture();try{await g.u.check();await g.u.download();assert.equal((await g.u.install(async()=>{throw Error("disk full");})).phase,"error");assert.ok(!g.trace.includes("install"));assert.ok(g.trace.includes("unlock"));}finally{g.cleanup();}
 }finally{f.cleanup();}
});

test("installer is checked again after a potentially long backup",async()=>{
 const f=fixture();try{await f.u.check();await f.u.download();const result=await f.u.install(async()=>{writeFileSync(f.path,Buffer.alloc(f.installer.length));return "/backup";});assert.equal(result.phase,"error");assert.ok(!f.trace.includes("install"));}finally{f.cleanup();}
});
