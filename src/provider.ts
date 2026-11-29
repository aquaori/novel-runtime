import {estimateTokens} from "./context.js";
export interface Usage {inputTokens:number;outputTokens:number;totalTokens:number;}
export interface GenerateRequest { instructions: string; context: string; signal?:AbortSignal; usageTag?:string; onDelta?:(text:string)=>void; }
export interface ModelProvider { generate(request: GenerateRequest): Promise<string>; }
export class MockProvider implements ModelProvider {
  constructor(private readonly output: string) {}
  async generate(_request: GenerateRequest) { return this.output; }
}
// Transport only. Token acquisition is deliberately separate and not implemented.
export class ResponsesProvider implements ModelProvider {
  constructor(private readonly token: () => Promise<string>, private readonly model: string, private readonly transport: typeof fetch = fetch,private readonly signal?:AbortSignal,private readonly onDelta?:(text:string)=>void,private readonly onUsage?:(usage:Usage,tag?:string)=>void) {}
  async generate(request: GenerateRequest): Promise<string> {
    const response = await this.transport("https://api.openai.com/v1/responses", {
      method:"POST",
      redirect:"error",
      signal:AbortSignal.any([AbortSignal.timeout(600000),...([this.signal,request.signal].filter(Boolean) as AbortSignal[])]),
      headers:{Authorization:"Bearer "+await this.token(),"Content-Type":"application/json"},
      body:JSON.stringify({model:this.model,instructions:request.instructions,input:request.context,store:false,stream:true})
    });
    if (!response.ok || !response.body) {if(response.status===429)throw new Error("模型额度或速率限制（HTTP 429）。已完成阶段会保留；请在额度恢复后继续，不会自动重试。");if(response.status===401)throw new Error("登录授权已失效（HTTP 401），请重新连接同一账号后恢复。");throw new Error("Responses request failed: "+response.status);}
    const reader=response.body.getReader();
    const decoder=new TextDecoder();
    let pending="", output="", completed=false;
    const consume=(frame:string)=>{
      const data=frame.split(/\r?\n/).filter(line=>line.startsWith("data:")).map(line=>line.slice(5).trimStart()).join("\n");
      if (!data || data==="[DONE]") return;
      const event=JSON.parse(data);
      if (event.type==="response.output_text.delta" && typeof event.delta==="string"){if(output.length+event.delta.length>2000000)throw Error("Inference output exceeds safety limit");output+=event.delta;(request.onDelta??this.onDelta)?.(event.delta);}
      if (event.type==="response.completed"&&!completed) {completed=true;const u=event.response?.usage;if(u&&[u.input_tokens,u.output_tokens,u.total_tokens].every(n=>Number.isSafeInteger(n)&&n>=0))this.onUsage?.({inputTokens:u.input_tokens,outputTokens:u.output_tokens,totalTokens:u.total_tokens},request.usageTag);}
      if (["error","response.failed","response.incomplete"].includes(event.type)) {const code=event.response?.error?.code??event.code;throw new Error("Inference did not complete"+(typeof code==="string"&&/^[a-zA-Z0-9_]{1,100}$/.test(code)?": "+code:""));}
    };
    try {
      while (true) {
        const {done,value}=await reader.read();
        pending+=decoder.decode(value,{stream:!done});
        const frames=pending.split(/\r?\n\r?\n/);
        pending=frames.pop() ?? "";if(pending.length>4000000)throw Error("Inference frame exceeds safety limit");
        for (const frame of frames) consume(frame);
        if (done) { if (pending.trim()) consume(pending); break; }
      }
    } finally { await reader.cancel().catch(()=>{}); reader.releaseLock(); }
    if (!completed || !output.trim()) throw new Error("Incomplete or empty inference output");
    return output;
  }
}

export class BudgetProvider implements ModelProvider {
 constructor(private readonly inner:ModelProvider,private readonly maxInput:number){}
 generate(req:GenerateRequest){const tokens=estimateTokens(req.instructions)+estimateTokens(req.context)+64;if(tokens>this.maxInput)throw Error("Input exceeds configured request budget: "+tokens+" / "+this.maxInput+". Reduce context or Skill budget.");return this.inner.generate(req);}
}
