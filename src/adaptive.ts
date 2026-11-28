import type {Scene} from "./skills.js";
export type WorkflowProfile="quick"|"standard"|"deep";
export type WorkflowChoice=WorkflowProfile|"auto";
export function chooseProfile(choice:unknown,scenes:Scene[]):WorkflowProfile{
 if(choice===undefined)return "standard";
 if(choice==="auto")return scenes.some(s=>["climax","ending","mystery","strategy","volume"].includes(s))?"deep":"standard";
 if(choice==="quick"||choice==="standard"||choice==="deep")return choice;
 throw Error("Unknown workflow profile");
}
export function callCeiling(profile:WorkflowProfile,repairs=0){return profile==="quick"?2:(profile==="deep"?5:4)+2*Math.max(0,Math.min(2,repairs));}
