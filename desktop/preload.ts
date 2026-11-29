import {contextBridge,ipcRenderer} from "electron";
const channels=["status","login","selectAccount","forget","models","document","deleteDocument","skill","deepReference","clearDeep","generate","resume","discard","prepare","commit","saveChapter","deleteChapter","archiveBranch","archiveProject","exportChapter","export","usage","config","branch","importDocuments","cancel","revise","events","manual","backup","archive","restore","project","volumes","entities","constraints","inspect","versions","history","working","importChapters","readChapter","readDocument","embed","recover","benchmark","backfill","backfillCommit","studioStatus","assistantStatus","planImpact","planSave","copilot","initialize","proposal","storyGraph","summaryGenerate","summarySave","summaryDelete","canonVersions","historyRevision","historyImpact","historyCommit","historyAcknowledge","taskTrace","graphExtract","draftGraph","batchPrepare","batchImpact","batchCommit","semanticAudit","quickEdit","bookArchive","bookRestore","revisionBatches","rollbackBatch","labRun","labImport","updateStatus","updateCheck","updateDownload","updateChannel","updateInstall"] as const;
const api=Object.fromEntries(channels.map(k=>[k,(arg?:unknown)=>ipcRenderer.invoke("novel:"+k,arg)]));
contextBridge.exposeInMainWorld("novel",{...api,
 setModalVisible:(visible:boolean)=>ipcRenderer.send("novel:modalVisible",visible),
 setTheme:(theme:"light"|"dark")=>ipcRenderer.send("novel:theme",theme),
 confirmResult:(id:string,approved:boolean)=>ipcRenderer.send("novel:confirmResult",id,approved),
 onConfirmRequest:(handler:(id:string,prompt:unknown)=>void)=>{
  const listener=(_event:unknown,id:string,prompt:unknown)=>handler(id,prompt);
  ipcRenderer.on("novel:confirmRequest",listener);
  return ()=>ipcRenderer.removeListener("novel:confirmRequest",listener);
 },
 onUpdateStatus:(handler:(data:unknown)=>void)=>{const listener=(_e:unknown,data:unknown)=>handler(data);ipcRenderer.on("novel:updateStatus",listener);return ()=>ipcRenderer.removeListener("novel:updateStatus",listener);},onLabProgress:(handler:(data:unknown)=>void)=>{const listener=(_e:unknown,data:unknown)=>handler(data);ipcRenderer.on("novel:labProgress",listener);return ()=>ipcRenderer.removeListener("novel:labProgress",listener);},onProgress:(handler:(type:string,data:string)=>void)=>{
 const a=(_e:unknown,s:string)=>handler("stage",s),b=(_e:unknown,s:string)=>handler("delta",s);
 ipcRenderer.on("novel:stage",a);ipcRenderer.on("novel:delta",b);
 return ()=>{ipcRenderer.removeListener("novel:stage",a);ipcRenderer.removeListener("novel:delta",b);};
}});
