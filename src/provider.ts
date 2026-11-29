import {estimateTokens} from "./context.js";
export interface Usage {inputTokens:number;outputTokens:number;totalTokens:number;}
export interface GenerateRequest { instructions: string; context: string; signal?:AbortSignal; usageTag?:string; onDelta?:(text:string)=>void; }
export interface ModelProvider { generate(request: GenerateRequest): Promise<string>; }
export class MockProvider implements ModelProvider {
  constructor(private readonly output: string) {}
  async generate(_request: GenerateRequest) { return this.output; }
}
export interface InferenceDiagnostic {
 phase:"authorization"|"transport"|"http"|"stream";
 httpStatus?:number;code?:string;param?:string;requestId?:string;
 bodyShape?:"error"|"detail"|"json"|"non-json"|"empty"|"oversized";detail?:string;
}
export class InferenceError extends Error {
 constructor(message:string,readonly diagnostic:InferenceDiagnostic){super(message);this.name="InferenceError";}
}
function identifier(v:unknown,secret=""){
 return typeof v==="string"&&/^[a-zA-Z0-9_.:[\]-]{1,150}$/.test(v)&&(!secret||!v.includes(secret))&&!/^sk-|^eyJ/.test(v)?v:undefined;
}
function safeDetail(v:unknown,secret:string){
 if(typeof v!=="string")return undefined;
 // No raw body, headers, authorization values, or request payloads in diagnostics.
 const s=(secret?v.split(secret).join("[redacted]"):v).replace(/Bearer\s+\S+/gi,"Bearer [redacted]").replace(/(?:sk-|sess-)[A-Za-z0-9_-]+/g,"[redacted]").replace(/[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}/g,"[redacted]").replace(/https?:\/\/\S+/gi,"[url]").replace(/[\r\n\t]+/g," ").replace(/[\x00-\x1f\x7f]/g,"");
 // Avoid reporting arbitrary echoed input. Only recognize short service diagnostic messages.
 return s.length<=400&&/input|array|parameter|unsupported|invalid|denied|permission|quota|limit|region|eligible|unavailable|routing|authorized|expired|request|scope|model|access|service|token/i.test(s)&&!/refresh_token|access_token|authorization:|password|api[_ -]?key/i.test(s)?s:undefined;
}
function requestId(response:Response,secret:string){return identifier(response.headers.get("x-request-id")??response.headers.get("request-id"),secret);}
async function httpDiagnostic(response:Response,secret:string):Promise<InferenceDiagnostic>{
 const d:InferenceDiagnostic={phase:"http",httpStatus:response.status,requestId:requestId(response,secret)};
 const reader=response.body?.getReader();if(!reader)return {...d,bodyShape:"empty"};
 let text="",size=0;
 try{
  const decoder=new TextDecoder();
  while(true){const {value,done}=await reader.read();if(done){text+=decoder.decode();break;}size+=value.byteLength;if(size>16384)return {...d,bodyShape:"oversized"};text+=decoder.decode(value,{stream:true});}
 }catch{return {...d,bodyShape:"non-json"};}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 if(!text.trim())return {...d,bodyShape:"empty"};
 try{
  const data=JSON.parse(text);
  if(data&&typeof data.error==="object"&&data.error!==null)return {...d,bodyShape:"error",code:identifier(data.error.code,secret),param:identifier(data.error.param,secret),detail:safeDetail(data.error.message,secret)};
  if(data&&typeof data.detail==="string")return {...d,bodyShape:"detail",detail:safeDetail(data.detail,secret)};
  return {...d,bodyShape:"json"};
 }catch{return {...d,bodyShape:"non-json"};}
}
function failureMessage(d:InferenceDiagnostic){
 const status=d.httpStatus;
 const base=d.phase==="authorization"?"Authorization failed":d.phase==="transport"?"Inference transport failed":d.phase==="stream"?"Inference did not complete":"Responses request failed";
 return base+(status?" (HTTP "+status+")":"")+(d.code?": "+d.code:"")+(d.param?" [param: "+d.param+"]":"")+(d.requestId?" [request: "+d.requestId+"]":"");
}
// Transport only. Token acquisition is deliberately separate.
export class ResponsesProvider implements ModelProvider {
  constructor(private readonly token: () => Promise<string>, private readonly model: string, private readonly transport: typeof fetch = fetch,private readonly signal?:AbortSignal,private readonly onDelta?:(text:string)=>void,private readonly onUsage?:(usage:Usage,tag?:string)=>void) {}
  async generate(request: GenerateRequest): Promise<string> {
    let secret:string;
    try{secret=await this.token();}catch(e){
      const m=e instanceof Error?e.message:"",status=Number(m.match(/HTTP (\d{3})/)?.[1]);
      const d:InferenceDiagnostic={phase:"authorization",httpStatus:Number.isFinite(status)?status:undefined};
      throw new InferenceError(failureMessage(d),d);
    }
    let response:Response;
    try{response = await this.transport("https://api.openai.com/v1/responses", {
      method:"POST",
      redirect:"error",
      signal:AbortSignal.any([AbortSignal.timeout(600000),...([this.signal,request.signal].filter(Boolean) as AbortSignal[])]),
      headers:{Authorization:"Bearer "+secret,"Content-Type":"application/json"},
      body:JSON.stringify({model:this.model,...(request.instructions.trim()?{instructions:request.instructions}:{}),input:[{role:"user",content:request.context}],store:false,stream:true})
    });}catch(e){
      const cause=e instanceof Error?e.cause:undefined;
      const code=identifier(cause&&typeof cause==="object"&&"code" in cause?cause.code:e instanceof Error?e.name:undefined,secret);
      const d:InferenceDiagnostic={phase:"transport",code};
      throw new InferenceError(failureMessage(d),d);
    }
    if(!response.ok||!response.body){const d=await httpDiagnostic(response,secret);throw new InferenceError(failureMessage(d),d);}
    const streamDiagnostic:InferenceDiagnostic={phase:"stream",httpStatus:response.status,requestId:requestId(response,secret)};
    const reader=response.body.getReader();
    const decoder=new TextDecoder();
    let pending="", output="", completed=false;
    const consume=(frame:string)=>{
      const data=frame.split(/\r?\n/).filter(line=>line.startsWith("data:")).map(line=>line.slice(5).trimStart()).join("\n");
      if (!data || data==="[DONE]") return;
      const event=JSON.parse(data);
      if (event.type==="response.output_text.delta" && typeof event.delta==="string"){if(output.length+event.delta.length>2000000)throw Error("Inference output exceeds safety limit");output+=event.delta;(request.onDelta??this.onDelta)?.(event.delta);}
      if (event.type==="response.completed"&&!completed) {completed=true;const u=event.response?.usage;if(u&&[u.input_tokens,u.output_tokens,u.total_tokens].every(n=>Number.isSafeInteger(n)&&n>=0))this.onUsage?.({inputTokens:u.input_tokens,outputTokens:u.output_tokens,totalTokens:u.total_tokens},request.usageTag);}
      if (["error","response.failed","response.incomplete"].includes(event.type)) {
        const error=event.response?.error??event.error??event;
        const d:InferenceDiagnostic={...streamDiagnostic,code:identifier(error.code??event.response?.incomplete_details?.reason,secret),param:identifier(error.param,secret),detail:safeDetail(error.message,secret)};
        throw new InferenceError(failureMessage(d),d);
      }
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
    } catch(e) {
      if(e instanceof InferenceError)throw e;
      const d:InferenceDiagnostic={...streamDiagnostic,code:identifier(e instanceof Error?e.name:undefined,secret)};
      throw new InferenceError(failureMessage(d),d);
    } finally { await reader.cancel().catch(()=>{}); reader.releaseLock(); }
    if (!completed || !output.trim()) throw new InferenceError("Incomplete or empty inference output",{...streamDiagnostic,code:completed?"empty_output":"missing_terminal_event"});
    return output;
  }
}

export class BudgetProvider implements ModelProvider {
 constructor(private readonly inner:ModelProvider,private readonly maxInput:number){}
 generate(req:GenerateRequest){const tokens=estimateTokens(req.instructions)+estimateTokens(req.context)+64;if(tokens>this.maxInput)throw Error("Input exceeds configured request budget: "+tokens+" / "+this.maxInput+". Reduce context or Skill budget.");return this.inner.generate(req);}
}
