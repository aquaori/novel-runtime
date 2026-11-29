import {test} from "node:test";
import assert from "node:assert/strict";
import {commandMatches} from "../src/command-search.js";
test("command search matches Chinese, mixed case, pinyin and initials without false unrelated matches",()=>{
 for(const q of ["林拂衣","林衣","linfuyi","lin fu yi","LFY","ＬＦＹ",""])assert.ok(commandMatches("林拂衣","人物档案","故事圣经",q),q);
 assert.ok(commandMatches("新建章节","","命令","xjzj"));
 assert.equal(commandMatches("林拂衣","人物档案","故事圣经","zzzzz"),false);
});
