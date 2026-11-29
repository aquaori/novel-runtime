import {test} from "node:test";
import assert from "node:assert/strict";
import {parseSemanticAudit} from "../src/semantic-audit.js";
test("semantic audit requires both exact quotes, rejects invented references",()=>{
 const good={category:"fact",quote:"她拿刀",referenceId:"r",referenceQuote:"她只有剑",explanation:"待核对武器变化"};
 const result=parseSemanticAudit(JSON.stringify([good,{...good,referenceQuote:"虚构"},{...good,referenceId:"fake"},good]),"她拿刀",[{id:"r",source:"chapter:1",text:"她只有剑",required:true,score:1}]);
 assert.equal(result.conflicts.length,1);assert.equal(result.rejected,2);
});
