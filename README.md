# Novel Runtime

本地优先的长篇中文小说创作工作台。Electron / React / TypeScript / LangGraph / SQLite。

## 运行

- Node.js 22+（建议当前受支持的 LTS）。`npm install`，然后 `npm run install:electron`。
- `npm run start:demo`：本地模拟模型，不联网，独立数据库；适合先体验完整工作流。
- `npm start`：正式工作台。通过 Continue with ChatGPT 主动连接符合条件的账号，选择官方返回的模型。
- Windows x64 便携包见 GitHub Actions 的成功运行所附 `novel-runtime-windows-x64` artifact；目前无代码签名。

## 创作流程

1. 设置书名、章节篇幅和上下文预算，导入世界观、大纲、人物等 Markdown / TXT。
2. 可选：导入解压后的 novel-writing Skill 目录（SKILL.md、references/）。默认轻介入配置在规划、审稿阶段加载规则；严格配置在写作时也加载语言基线。
3. 指定场景、章目标和相关人物/伏笔检索词，执行上下文编译、规划、写作、审稿、事件提取。完成阶段持久化，失败可恢复。
4. 检查右侧来源、审稿和带原文证据的状态提议；可定向修订、手动修改事件，正文变化后重新提取。确认提交才进入正式历史。
5. 可从指定章节创建剧情分支，导出 Markdown，或备份当前分支的正式章节、事件、配置与知识文档到 JSON；恢复到新分支，不覆盖原项目。备份不包含未提交草稿、任务、账号或 Skill，需另行保留/导入。
6. 不连接模型也能粘贴手动稿件、手动补充状态提议并确认提交；此模式未进行模型审稿或自动提取。

## 测试

```sh
npm run typecheck
npm test
npm run demo
npm run build
npm run test:e2e
npm run benchmark
npm run benchmark:pack -- ./benchmark-output
npm run package:win
```

Linux E2E 需要可用显示环境（CI 使用 xvfb）。真实 SIWC 登录及推理资格取决于账号、OpenAI 当前政策与应用注册，CI 使用模拟模型，不能证明真实额度或文学质量。应用不绕过平台限额，也不自动轮换账号。See PRIVACY.md, ARCHITECTURE.md, ROADMAP.md and PROGRESS.md.
