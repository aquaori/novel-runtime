import {test} from "node:test";
import assert from "node:assert/strict";
import {validBranchName} from "../src/branch-name.js";
test("branch path names accept main and Chinese, reject path escape and Windows devices",()=>{
 for(const name of ["main","branch-1","新剧情"])assert.equal(validBranchName(name),true);
 for(const name of ["..","../main","x/y","x\\y","CON","NUL",""])assert.equal(validBranchName(name),false);
});
