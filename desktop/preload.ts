import {contextBridge,ipcRenderer} from "electron";
const channels=["status","login","selectAccount","forget","models","document","deleteDocument","skill","deepReference","clearDeep","generate","resume","discard","prepare","commit","export","usage","config","branch","importDocuments","cancel","revise","events","manual","backup","archive","restore","project","volumes","entities","constraints","inspect","versions","history","working","importChapters","readChapter","readDocument","embed","recover","benchmark","backfill","backfillCommit","studioStatus","planImpact","planSave","copilot","initialize","proposal","storyGraph","summaryGenerate","summarySave","summaryDelete","canonVersions","historyRevision","historyImpact","historyCommit","historyAcknowledge","taskTrace","graphExtract","draftGraph","batchPrepare","batchImpact","batchCommit","semanticAudit","quickEdit","bookArchive","bookRestore","revisionBatches","rollbackBatch"] as const;
const api=Object.fromEntries(channels.map(k=>[k,(arg?:unknown)=>ipcRenderer.invoke("novel:"+k,arg)]));
contextBridge.exposeInMainWorld("novel",{...api,onProgress:(handler:(type:string,data:string)=>void)=>{
 const a=(_e:unknown,s:string)=>handler("stage",s),b=(_e:unknown,s:string)=>handler("delta",s);
 ipcRenderer.on("novel:stage",a);ipcRenderer.on("novel:delta",b);
 return ()=>{ipcRenderer.removeListener("novel:stage",a);ipcRenderer.removeListener("novel:delta",b);};
}});
