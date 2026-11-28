import {contextBridge,ipcRenderer} from "electron";
const channels=["status","login","forget","models","document","deleteDocument","skill","generate","resume","discard","prepare","commit","export"] as const;
const api=Object.fromEntries(channels.map(k=>[k,(arg?:unknown)=>ipcRenderer.invoke("novel:"+k,arg)]));
contextBridge.exposeInMainWorld("novel",api);
