export const knowledgeStatuses=["canonical","planned","proposed","rejected"] as const;
export type KnowledgeStatus=typeof knowledgeStatuses[number];
export const knowledgeCategories=["charter","world","character","outline","foreshadow","style","notes"] as const;
export type KnowledgeCategory=typeof knowledgeCategories[number];
export interface KnowledgeMeta {status:KnowledgeStatus;category:KnowledgeCategory;effectiveChapter:number;}
export const defaultKnowledge:KnowledgeMeta={status:"canonical",category:"notes",effectiveChapter:0};
export function parseKnowledgeMeta(raw:unknown):KnowledgeMeta{
 if(raw===undefined)return {...defaultKnowledge};
 if(!raw||typeof raw!=="object")throw Error("Invalid knowledge metadata");
 const m={...defaultKnowledge,...raw} as KnowledgeMeta;
 if(!knowledgeStatuses.includes(m.status)||!knowledgeCategories.includes(m.category)||!Number.isSafeInteger(m.effectiveChapter)||m.effectiveChapter<0)throw Error("Invalid knowledge metadata");
 return {status:m.status,category:m.category,effectiveChapter:m.effectiveChapter};
}
export function knowledgeAvailable(meta:KnowledgeMeta,chapter:number){
 return meta.status==="planned"||meta.status==="canonical"&&meta.effectiveChapter<=chapter;
}
export function knowledgeLabel(meta:KnowledgeMeta){
 return meta.status==="planned"?"[未来规划，非已发生事实] ":"";
}
