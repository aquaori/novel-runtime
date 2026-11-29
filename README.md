# Novel Runtime 1.0 RC

本地优先的长篇中文小说创作工作台。Electron / React / TypeScript / LangGraph / SQLite / Tiptap。

## 快速开始

- Windows x64 便携版：在 PR #1 的最新成功 CI 下载 `novel-runtime-windows-x64` artifact。未签名；不要使用失败或取消的运行。
- 源码：Node.js 22+，`npm ci`、`npm run install:electron`、`npm start`。
- 离线体验：`npm run start:demo`。独立数据库、模拟模型，不使用账号额度。
- 0.1/0.2 原有数据库仍在原位置，作为“原始项目”。升级前建议备份。草稿和正式正文以 Markdown 文本为准。

## 工作流程

1. 创建小说工程、分卷与剧情分支；导入世界观、正文和 Skill。正式设定、未来规划、待定与废弃资料隔离。
2. 通过“创作工作台”与作者 Copilot 讨论、检索资料，审核知识、实体、规则、大纲或创作任务提案。初始化助手对选中的文档生成提案，不自动写入正式知识。
3. 在大纲规划中编辑全书/卷/剧情单元/章/场景，检查范围和依赖，预览改动影响。可拖动同章场景顺序。规划与正文状态分离。
4. 在叙事图谱维护故事内时间、地点、移动规则、因果链、角色获知/使用信息和伏笔；可从指定正式章节提议增量，需确认。没有足够信息时保留未知，禁止假造精确时间。
5. 编辑正文，按目标选择快速（2次）、常规（4次）、深度（5次）或自动模式。自动修订最多另加4次；双向证据核验、图谱提取各可额外启用一次请求，均默认关闭。审稿及提取未完成可以恢复或找回正文。
6. 原始 Markdown 编辑、富文本编辑、阅读/专注、查找、版本差异。富文本转换可能改变 Markdown 表达，必须显式审核差异后应用到工作副本。正式提交前核对状态及可选图谱。
7. 单章或跨章原子修订时检查原文证据、后续状态回放和规则，旧稿归档；之后的章节进入复核队列，完成才允许继续。恢复旧稿也必须重新验证。冲突不自动覆盖。
8. 历史摘要可手动填写或调用模型提议，需确认。与原文指纹绑定，原文改动后不再召回过期摘要。上下文预算、检索轨迹、模型用量、任务日志可检查。
9. 导出正文 Markdown、正式项目 JSON、完整分支档案或整本小说所有分支档案。完整档案保留工作副本、草稿、任务日志、修订历史、对话、提案和已导入 Skill 文本，不含账户凭据、源目录路径或向量缓存。恢复到新分支/新工程，不覆盖现有数据。JSON 档案未加密，上限100 MB。
10. 选中正文可使用一次模型请求进行局部修改，仍需重新验收。使用指南及 Ctrl/⌘+S、Ctrl/⌘+F、Ctrl/⌘+Shift+J 快捷键可从侧栏查看。

本地语义索引可在项目配置启用本机 Ollama 嵌入模型，手动建立索引，留空则使用词法、实体关联检索。需确认模型真实本地运行。

## Tests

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

真实 SIWC 登录和模型发现已由作者在旧版实测成功，真实生成尚受订阅额度限制。CI 使用合成文本与模拟模型，不代表实际文学质量或真实模型可用性。详见 ARCHITECTURE.md、PRIVACY.md、ROADMAP.md、PROGRESS.md 和 docs/VISION-0.5.md。

## 本地自动化验收

从侧栏打开 Lab Runner，选择离线、标准或深度验收。完整源码测试可执行 `npm run lab:source -- ./lab-output`。详见 [Lab Runner 使用说明](docs/LAB-RUNNER.md)。

## 应用内更新

Windows 安装版使用 GitHub Releases + Ed25519 签名清单。首次配置发布密钥及安装说明见 [应用更新](docs/UPDATES.md)。普通 CI 便携版不启用更新安装。
