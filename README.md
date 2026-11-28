# Novel Runtime 0.2

面向长篇中文小说的本地优先创作工作台。Electron / React / TypeScript / LangGraph / SQLite。

## 快速开始

- Windows x64 便携版：从本仓库最新成功的 GitHub Actions 运行下载 `novel-runtime-windows-x64`。未签名。
- 源码运行：Node.js 22+，`npm ci`、`npm run install:electron`、`npm start`。
- 离线演示：`npm run start:demo`。使用独立数据目录和模拟模型。
- 0.1 的原有数据库仍位于原目录，在小说工程中显示为“原始项目”，不自动覆盖或清除。升级前建议导出备份。

## 长篇创作

1. 创建独立小说，设置书名、分卷、预计篇幅和预算。旧章节可按文件名自然排序批量导入；导入仅确认正文，随后可逐章提取历史状态。
2. 导入 Markdown/TXT，给资料标注正式、规划、待定或废弃及生效章节。人物别名/依赖、世界规则支持结构化配置。
3. 导入解压后的 novel-writing Skill 文件夹；按需选择主戏型和附加戏型。轻介入默认保留原生语言，严格模式加载语言基线。
4. 输入目标、检索词，查看检索预览，开始规划、写作、审稿、事件提取。可选最多两轮自动局部修订，默认关闭。预算与额度出错不会自动重试；完成阶段可以恢复或找回正文。
5. 审查右侧原文证据、状态提议及审稿，定向修订或编辑工作副本，重新验收后再提交。正式稿与未提交工作副本隔离；工作副本延迟自动保存，切换工程前保存。
6. 创建分支、查询历史状态和未回收伏笔，查看稿件版本差异。导出 Markdown 或当前分支正式项目 JSON；恢复到新分支。

## 可选本地向量检索

在项目参数中填写本机 Ollama 的本地嵌入模型名，随后主动建立/补全索引。只访问 `127.0.0.1:11434/api/embed`，不会自动下载模型或启用云端模型。请确认 Ollama 确实使用本地模型。没有本地服务时留空，全文/实体检索仍可用。

## 验证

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

桌面工作台也可逐个运行独立匿名写作命题；原生/完整规则注入各1次请求，分阶段介入最多4次。输出匿名正文及 private 映射，实际模型调用消耗订阅额度。

真实 SIWC 登录和模型列表已由作者在 0.1 实测成功。0.2 自动化测试使用模拟模型；真实流式推理、文学评估与本地 Ollama 模型效果仍需实测。详见 ARCHITECTURE.md、PRIVACY.md、ROADMAP.md、PROGRESS.md。
