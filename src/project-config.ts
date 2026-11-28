export interface ProjectConfig {title:string;targetChapters:number;volumes:number;minChars:number;maxChars:number;mainlinePercent:number;}
export const defaultConfig:ProjectConfig={title:"未命名小说",targetChapters:500,volumes:5,minChars:1800,maxChars:2600,mainlinePercent:70};
export function parseProjectConfig(raw:unknown):ProjectConfig{
 if(!raw||typeof raw!=="object")throw new Error("Invalid project config");
 const c=raw as ProjectConfig;
 if(typeof c.title!=="string"||!c.title.trim()||c.title.length>200)throw new Error("Invalid project title");
 for(const k of ["targetChapters","volumes","minChars","maxChars","mainlinePercent"] as const)if(!Number.isSafeInteger(c[k])||c[k]<1)throw new Error("Invalid "+k);
 if(c.targetChapters>100000||c.volumes>c.targetChapters||c.minChars>c.maxChars||c.maxChars>20000||c.mainlinePercent>100)throw new Error("Invalid project bounds");
 return {...c};
}
