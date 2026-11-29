import { Annotation, StateGraph, START, END, MemorySaver, interrupt } from "@langchain/langgraph";
import { compileContext, type ContextRecord } from "./context.js";
import type { ModelProvider } from "./provider.js";
const State = Annotation.Root({
  records: Annotation<ContextRecord[]>(),
  budget: Annotation<number>(),
  instructions: Annotation<string>(),
  context: Annotation<string>(),
  draft: Annotation<string>(),
  warnings: Annotation<string[]>(),
  approved: Annotation<boolean>(),
});
export function makeWorkflow(provider: ModelProvider, checkpointer = new MemorySaver()) {
  return new StateGraph(State)
    .addNode("compile", (s) => ({context:compileContext(s.records,s.budget).text}))
    .addNode("generateDraft", async (s) => ({draft:await provider.generate({instructions:s.instructions,context:s.context})}))
    .addNode("review", (s) => ({warnings:s.draft.trim() ? [] : ["Empty draft"]}))
    .addNode("approval", (s) => {
      const decision: unknown = interrupt({draft:s.draft,warnings:s.warnings});
      return {approved:decision===true && s.warnings.length===0};
    })
    .addEdge(START,"compile").addEdge("compile","generateDraft").addEdge("generateDraft","review").addEdge("review","approval").addEdge("approval",END)
    .compile({checkpointer});
}
