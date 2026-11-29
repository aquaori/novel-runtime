import {app,net} from "electron";
import updater from "electron-updater";
import {readFileSync,existsSync} from "node:fs";
import {join} from "node:path";
import {parseVersion,type UpdateChannel,type UpdateStatus} from "../src/update-policy.js";
import {atomicText} from "../src/update-backup.js";
import {UpdateRuntime} from "../src/update-runtime.js";
const {autoUpdater}=updater;
const allowed=new Set(["api.github.com","github.com","release-assets.githubusercontent.com","objects.githubusercontent.com"]);
async function bounded(url:string,limit:number):Promise<Buffer>{
 const signal=AbortSignal.timeout(20000);
 let response:Response|undefined;
 for(let hops=0;hops<=5;hops++){
  const target=new URL(url);
  if(target.protocol!=="https:"||!allowed.has(target.hostname)||target.username||target.password||target.port)throw Error("Untrusted update redirect");
  response=await net.fetch(url,{signal,redirect:"manual",headers:{"User-Agent":"Novel-Runtime-Updater","Accept":target.hostname==="api.github.com"?"application/vnd.github+json":"application/octet-stream"}});
  if(![301,302,303,307,308].includes(response.status))break;
  const location=response.headers.get("location");await response.body?.cancel().catch(()=>{});
  if(!location||hops===5)throw Error("Invalid update redirect");url=new URL(location,url).href;
 }
 if(!response||!response.ok||!response.body)throw Error("Update service HTTP "+(response?.status??0));
 const reader=response.body.getReader(),parts:Buffer[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw Error("Update response too large");parts.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 return Buffer.concat(parts);
}
export class UpdateManager {
 private runtime:UpdateRuntime;private timer?:ReturnType<typeof setInterval>;private first?:ReturnType<typeof setTimeout>;
 constructor(root:string,trustPath:string,demo:boolean,notify:(s:UpdateStatus)=>void,unlock:()=>void){
  const version=app.getVersion(),defaultChannel=parseVersion(version).preview?"preview":"stable";let channel:UpdateChannel=defaultChannel;
  try{const value=JSON.parse(readFileSync(join(root,"update-settings.json"),"utf8"));if(value.channel==="stable"||value.channel==="preview")channel=value.channel;}catch{}
  const disabled=demo||!app.isPackaged||process.platform!=="win32"||process.arch!=="x64"||process.env.PORTABLE_EXECUTABLE_FILE||!existsSync(join(process.resourcesPath,"app-update.yml"));
  let publicKey="";try{publicKey=JSON.parse(readFileSync(trustPath,"utf8")).publicKey??"";}catch{}
  this.runtime=new UpdateRuntime(version,channel,typeof publicKey==="string"?publicKey:"",{
   read:bounded,async checkMetadata(base,oldBase){
    autoUpdater.setFeedURL({provider:"generic",url:base,channel:"latest"});autoUpdater.channel="latest";autoUpdater.allowDowngrade=false;autoUpdater.allowPrerelease=true;
    autoUpdater.previousBlockmapBaseUrlOverride=oldBase;
    const result=await autoUpdater.checkForUpdates();if(!result)throw Error("Update provider unavailable");return result.updateInfo;
   },download:()=>autoUpdater.downloadUpdate(),install:()=>autoUpdater.quitAndInstall(true,true),
   saveChannel:value=>atomicText(join(root,"update-settings.json"),JSON.stringify({channel:value})),notify,unlock
  },disabled?"仅正式 Windows NSIS 安装版支持自动更新":undefined);
  if(this.runtime.get().phase==="disabled")return;
  autoUpdater.autoDownload=false;autoUpdater.autoInstallOnAppQuit=false;autoUpdater.allowPrerelease=true;autoUpdater.allowDowngrade=false;autoUpdater.disableWebInstaller=true;autoUpdater.logger=null;
  autoUpdater.on("download-progress",p=>this.runtime.progress(p.percent));
  autoUpdater.on("error",e=>this.runtime.installerError(e));
  this.first=setTimeout(()=>void this.check(),10000);this.timer=setInterval(()=>void this.check(),30*60*1000);this.first.unref();this.timer.unref();
 }
 get(){return this.runtime.get();}
 channel(value:unknown){return this.runtime.channel(value);}
 check(){return this.runtime.check();}
 download(){return this.runtime.download();}
 install(backup:()=>Promise<string|undefined>){return this.runtime.install(backup);}
 stop(){if(this.first)clearTimeout(this.first);if(this.timer)clearInterval(this.timer);}
}
