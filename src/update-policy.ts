import {createPublicKey,verify,createHash} from "node:crypto";
import {createReadStream} from "node:fs";
export const updateRepository="aquaori/novel-runtime";
export type UpdateChannel="stable"|"preview";
export type UpdatePhase="disabled"|"idle"|"checking"|"current"|"available"|"downloading"|"ready"|"installing"|"error";
export interface UpdateStatus {phase:UpdatePhase;version:string;channel:UpdateChannel;target?:string;percent?:number;message?:string;backup?:string;}
export interface UpdateManifest {schema:1;repository:string;version:string;channel:UpdateChannel;file:string;size:number;sha512:string;metadataSha512:string;}
const versionPattern=/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})(?:-(alpha|beta|rc)\.(0|[1-9]\d{0,5}))?$/;
export function parseVersion(s:unknown){
 if(typeof s!=="string")throw Error("Invalid release version");
 const m=s.match(versionPattern);if(!m)throw Error("Unsupported release version");
 return {parts:[Number(m[1]),Number(m[2]),Number(m[3]),m[4]?["alpha","beta","rc"].indexOf(m[4]):3,Number(m[5]??0)],preview:!!m[4]};
}
export function compareVersions(a:string,b:string){const x=parseVersion(a).parts,y=parseVersion(b).parts;for(let i=0;i<x.length;i++)if(x[i]!==y[i])return Math.sign(x[i]-y[i]);return 0;}
export function releaseBase(version:string){parseVersion(version);return "https://github.com/"+updateRepository+"/releases/download/v"+version+"/";}
export function chooseRelease(raw:unknown,current:string,channel:UpdateChannel):string|undefined{
 if(!Array.isArray(raw)||raw.length>100)throw Error("Invalid release list");
 const candidates:string[]=[];
 for(const r of raw){
  if(!r||r.draft!==false||typeof r.tag_name!=="string"||!r.tag_name.startsWith("v"))continue;
  const v=r.tag_name.slice(1);try{
   const parsed=parseVersion(v);if(parsed.preview!==r.prerelease||channel==="stable"&&parsed.preview||compareVersions(v,current)<=0)continue;
   candidates.push(v);
  }catch{}
 }
 return candidates.sort((a,b)=>compareVersions(b,a))[0];
}
export function manifestDigest(bytes:Buffer){return createHash("sha512").update(bytes).digest("base64");}
const digest=(x:unknown):x is string=>typeof x==="string"&&/^[A-Za-z0-9+/]{86}==$/.test(x)&&Buffer.from(x,"base64").length===64;
export function verifiedManifest(bytes:Buffer,signature:Buffer,publicKey:string,version:string,current:string,channel:UpdateChannel):UpdateManifest{
 if(bytes.length>16384||signature.length!==64||!publicKey.trim())throw Error("Missing or invalid update signature");
 const key=createPublicKey(publicKey);
 if(key.asymmetricKeyType!=="ed25519"||!verify(null,bytes,key,signature))throw Error("Update signature verification failed");
 const x=JSON.parse(bytes.toString("utf8")) as UpdateManifest;
 const v=parseVersion(x.version);
 if(x.schema!==1||x.repository!==updateRepository||x.version!==version||compareVersions(x.version,current)<=0||x.channel!==(v.preview?"preview":"stable")||channel==="stable"&&v.preview||x.file!=="Novel-Runtime-Setup-"+x.version+".exe"||!Number.isSafeInteger(x.size)||x.size<1||x.size>1024*1024*1024||!digest(x.sha512)||!digest(x.metadataSha512))throw Error("Invalid signed update manifest");
 return x;
}
export function verifyUpdateMetadata(m:UpdateManifest,raw:unknown){
 const x=raw as {version?:string;files?:{url?:string;sha512?:string;size?:number}[];path?:string;sha512?:string;packages?:unknown};
 if(!x||x.version!==m.version||!Array.isArray(x.files)||x.files.length!==1||x.packages!==undefined)throw Error("Unexpected update metadata");
 const f=x.files[0];
 if(f.url!==m.file||f.sha512!==m.sha512||f.size!==m.size||x.path!==undefined&&x.path!==m.file||x.sha512!==undefined&&x.sha512!==m.sha512)throw Error("Update metadata does not match signed manifest");
}
export async function verifyInstaller(path:string,m:UpdateManifest){
 const hash=createHash("sha512");let size=0;
 for await(const part of createReadStream(path)){const bytes=part as Buffer;size+=bytes.length;if(size>m.size)throw Error("Update installer exceeds signed size");hash.update(bytes);}
 if(size!==m.size||hash.digest("base64")!==m.sha512)throw Error("Update installer integrity verification failed");
}
