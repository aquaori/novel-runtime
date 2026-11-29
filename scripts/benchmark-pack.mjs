import {readFile,mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
const target=process.argv[2];if(!target)throw new Error("Usage: npm run benchmark:pack -- NEW_DIRECTORY");
const tasks=JSON.parse(await readFile(new URL("../benchmarks/tasks.json",import.meta.url),"utf8"));
await mkdir(target);await mkdir(join(target,"prompts"));
const rows=[];
for(const task of tasks){
 for(const condition of ["native","full","adaptive"]){
  const id=randomUUID().slice(0,8);rows.push({id,task:task.id,condition});
  const base="写一篇独立中文短篇，标题《"+task.title+"》，正文1500–2000个汉字，不含标题、标点和数字。只输出标题和正文。\n"+task.prompt;
  const directive=condition==="native"?"不加载任何写作 Skill。":condition==="full"?"按照原 novel-writing Skill 的完整适用路由写作。": "使用 novel-writing Skill 按阶段介入：规划读取结构模块，正文保留原生语言，初稿后加载语言基线审稿，只定向修正问题。";
  await writeFile(join(target,"prompts",id+".txt"),directive+"\n"+base);
 }
}
await writeFile(join(target,"PRIVATE-MAPPING.json"),JSON.stringify(rows,null,2));
await writeFile(join(target,"JUDGE.txt"),"匿名评审，只看作品，不看映射或模型。语言自然度15、人物10、对白10、细节10、情感10、句段节奏5；情节10、逻辑10、叙事节奏10、完成度10。Q为十项之和，W为前六项/60×100。输出每篇原始分项和理由。H采用8项各0–4的缺陷分（固定句式、修辞、身体反应、对白、重复、叙事人工感、工具人、强行升华），越低越好。另检查字数与命题合规。");
console.log("Created 9 prompts; keep PRIVATE-MAPPING.json and prompts away from judges. Give judges anonymous generated manuscripts only.");
