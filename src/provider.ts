export interface GenerateRequest { instructions: string; context: string; }
export interface ModelProvider { generate(request: GenerateRequest): Promise<string>; }
export class MockProvider implements ModelProvider {
  constructor(private readonly output: string) {}
  async generate(_request: GenerateRequest) { return this.output; }
}
// Transport only. Token acquisition is deliberately separate and not implemented.
export class ResponsesProvider implements ModelProvider {
  constructor(private readonly token: () => Promise<string>, private readonly model: string, private readonly transport: typeof fetch = fetch) {}
  async generate(request: GenerateRequest): Promise<string> {
    const response = await this.transport("https://api.openai.com/v1/responses", {
      method:"POST",
      headers:{Authorization:"Bearer "+await this.token(),"Content-Type":"application/json"},
      body:JSON.stringify({model:this.model,instructions:request.instructions,input:request.context,store:false,stream:true})
    });
    if (!response.ok || !response.body) throw new Error("Responses request failed: "+response.status);
    const reader=response.body.getReader();
    const decoder=new TextDecoder();
    let pending="", output="", completed=false;
    const consume=(frame:string)=>{
      const data=frame.split(/\r?\n/).filter(line=>line.startsWith("data:")).map(line=>line.slice(5).trimStart()).join("\n");
      if (!data || data==="[DONE]") return;
      const event=JSON.parse(data);
      if (event.type==="response.output_text.delta" && typeof event.delta==="string") output+=event.delta;
      if (event.type==="response.completed") completed=true;
      if (["error","response.failed","response.incomplete"].includes(event.type)) throw new Error("Inference did not complete");
    };
    try {
      while (true) {
        const {done,value}=await reader.read();
        pending+=decoder.decode(value,{stream:!done});
        const frames=pending.split(/\r?\n\r?\n/);
        pending=frames.pop() ?? "";
        for (const frame of frames) consume(frame);
        if (done) { if (pending.trim()) consume(pending); break; }
      }
    } finally { await reader.cancel().catch(()=>{}); reader.releaseLock(); }
    if (!completed || !output.trim()) throw new Error("Incomplete or empty inference output");
    return output;
  }
}
