export type Stage="plan"|"write"|"audit";
export const sceneTypes=["daily","combat","mystery","relationship","transition","strategy","timeSkip","exploration","ensemble","climax","ending","volume","midbook"] as const;
export type Scene=typeof sceneTypes[number];
export interface SkillModule {id:string; text:string; stages:Stage[]; scenes:Scene[]; priority:number; }
export function routeSkills(modules:readonly SkillModule[],stage:Stage,scene:Scene|readonly Scene[],budget:number){
  if(!Number.isSafeInteger(budget)||budget<0)throw new Error("Invalid skill budget");
  const chosen:SkillModule[]=[];let units=0;
  for(const m of [...modules].sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id))){
    if(!m.stages.includes(stage)||!(Array.isArray(scene)?scene:[scene]).some(x=>m.scenes.includes(x as Scene)))continue;
    const cost=[...m.text].length;
    if(units+cost>budget)continue;
    chosen.push(m);units+=cost;
  }
  return {chosen,units};
}
export const baseline:SkillModule[]=[
 {id:"language-audit",text:"检查套话、对白同质化、无必要的情绪反应；只修具体问题，保留好的原句。",stages:["audit"],scenes:[...sceneTypes],priority:10},
 {id:"combat-clarity",text:"明确行动目标、空间关系、能力限制、因果和胜利代价。",stages:["plan","audit"],scenes:["combat"],priority:9},
 {id:"mystery-evidence",text:"区分事实、线索、角色猜测与结论，检查证据是否足够。",stages:["plan","audit"],scenes:["mystery"],priority:9},
 {id:"daily-restraint",text:"保留普通生活细节，避免为了收束主题强行制造冲突。",stages:["plan","audit"],scenes:["daily","relationship","transition"],priority:9},
];
