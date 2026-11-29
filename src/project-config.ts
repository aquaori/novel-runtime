export interface ProjectConfig {title:string;targetChapters:number;volumes:number;minChars:number;maxChars:number;mainlinePercent:number;contextBudget:number;recentChapters:number;skillBudget:number;tokenBudget?:number;autoRevision?:number;requestBudget?:number;embeddingModel?:string;}
export const defaultConfig:ProjectConfig={title:"未命名小说",targetChapters:500,volumes:5,minChars:1800,maxChars:2600,mainlinePercent:70,contextBudget:32000,recentChapters:2,skillBudget:24000,tokenBudget:24000,autoRevision:0,requestBudget:48000,embeddingModel:""};
export function parseProjectConfig(raw:unknown):ProjectConfig{
 if(!raw||typeof raw!=="object")throw new Error("Invalid project config");
 const c={...defaultConfig,...raw} as ProjectConfig;
 if(typeof c.title!=="string"||!c.title.trim()||c.title.length>200)throw new Error("Invalid project title");
 for(const k of ["targetChapters","volumes","minChars","maxChars","mainlinePercent","contextBudget","recentChapters","skillBudget"] as const)if(!Number.isSafeInteger(c[k])||c[k]<1)throw new Error("Invalid "+k);
 if(!Number.isSafeInteger(c.tokenBudget)||c.tokenBudget!<1000||c.tokenBudget!>128000||!Number.isSafeInteger(c.autoRevision)||c.autoRevision!<0||c.autoRevision!>2)throw new Error("Invalid inference bounds");
 if(!Number.isSafeInteger(c.requestBudget)||c.requestBudget!<2000||c.requestBudget!>256000||typeof c.embeddingModel!=="string"||c.embeddingModel.length>100||c.embeddingModel&&!/^[a-zA-Z0-9_.:/-]+$/.test(c.embeddingModel))throw Error("Invalid request or embedding configuration");
 if(c.targetChapters>100000||c.volumes>c.targetChapters||c.minChars>c.maxChars||c.maxChars>20000||c.mainlinePercent>100||c.contextBudget>128000||c.contextBudget<2000||c.recentChapters>10||c.skillBudget>64000||c.skillBudget<2000)throw new Error("Invalid project bounds");
 return {title:c.title,targetChapters:c.targetChapters,volumes:c.volumes,minChars:c.minChars,maxChars:c.maxChars,mainlinePercent:c.mainlinePercent,contextBudget:c.contextBudget,recentChapters:c.recentChapters,skillBudget:c.skillBudget,tokenBudget:c.tokenBudget,autoRevision:c.autoRevision,requestBudget:c.requestBudget,embeddingModel:c.embeddingModel};
}
