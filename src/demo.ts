import { Command } from "@langchain/langgraph";
import { MockProvider } from "./provider.js";
import { makeWorkflow } from "./workflow.js";
const graph=makeWorkflow(new MockProvider("她推开门，屋里还亮着灯。"));
const config={configurable:{thread_id:"demo"}};
await graph.invoke({records:[{id:"canon-1",text:"主角晚上回家。",source:"chapter-1",required:true,score:1}],budget:1000,instructions:"写一段自然的中文。"},config);
const final=await graph.invoke(new Command({resume:true}),config);
console.log(JSON.stringify({draft:final.draft,approved:final.approved}));
