import {app,net} from "electron";
import updater from "electron-updater";
import {readFileSync,existsSync} from "node:fs";
import {join} from "node:path";
import {parseVersion,type UpdateChannel,type UpdateStatus} from "../src/update-policy.js";
import {atomicText} from "../src/update-backup.js";
import {UpdateRuntime} from "../src/update-runtime.js";
const {autoUpdater}=updater;
const allowed=new Set(["api.github.com","github.com","release-assets.githubusercontent.com","objects.githubusercontent.com"]);
function validateUrl(url:string){
 const target=new URL(url);
 if(target.protocol!=="https:"||!allowed.has(target.hostname)||target.username||target.password||target.port)throw Error("Untrusted update redirect");
 return target;
}
// Electron net.fetch can reject manual redirects instead of returning their headers.
// Use ClientRequest's explicit redirect event and validate every hop before following.
function bounded(url:string,limit:number):Promise<Buffer>{
 const target=validateUrl(url);
 return new Promise((resolve,reject)=>{
  const req=net.request({url,method:"GET",redirect:"manual",useSessionCookies:false});
  let done=false,hops=0,size=0;const parts:Buffer[]=[];
  const timer=setTimeout(()=>fail(Error("Update request timed out")),20000);
  function fail(e:unknown){if(done)return;done=true;clearTimeout(timer);reject(e);req.abort();}
  req.setHeader("User-Agent","Novel-Runtime-Updater");
  req.setHeader("Accept",target.hostname==="api.github.com"?"application/vnd.github+json":"application/octet-stream");
  req.on("redirect",(_status,_method,next)=>{try{if(++hops>5)throw Error("Too many update redirects");validateUrl(next);req.followRedirect();}catch(e){fail(e);}});
  req.on("response",response=>{
   if(response.statusCode<200||response.statusCode>=300){fail(Error("Update service HTTP "+response.statusCode));return;}
   response.on("data",(chunk:Buffer)=>{if(done)return;size+=chunk.length;if(size>limit){fail(Error("Update response too large"));return;}parts.push(Buffer.from(chunk));});
   response.on("error",fail);response.on("aborted",()=>fail(Error("Update response aborted")));
   response.on("end",()=>{if(done)return;done=true;clearTimeout(timer);resolve(Buffer.concat(parts));});
  });
  req.on("error",fail);req.on("abort",()=>fail(Error("Update request aborted")));req.end();
 });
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
