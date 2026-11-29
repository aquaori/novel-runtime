# Lab Runner · 本地验收

## Windows 便携版
1. 打开侧栏 Lab Runner · 本地验收。无需运行 Codex。离线测试不需要登录；真实测试先连接 ChatGPT 并选择模型。
2. 选择标准档（最多20次，全部标准场景上限13次）或深度档（最多60次，含写作对照时上限31次）。写作对照需要导入 novel-writing Skill，且需单独勾选允许使用标准模块。
3. 选择报告目录，确认开始。额度不足时停止后续真实请求；离线回归不消耗额度。取消不会删除已经落盘的报告。
4. 结果保存在 novel-lab-UUID/REPORT.md、private/report.json、private/mapping.json 和 blind/。直接将 lab-report.zip 交给开发者（如中断未生成 ZIP，提供 REPORT.md 与 private/report.json）；盲评只分享 blind/，不要给评审映射。
5. 真实调用记录的是发起次数、延迟、文本 BPE 估算以及服务端实际返回用量（若有）。429 不重试、不切换账号。失败用例可能保留独立合成数据库快照；模型响应保留前16000字符用于定位。报告仅合成测试数据，不读取正式小说或账号凭据。启用导入 Skill 时可能在模型响应中反映其内容，分享前检查。

## 源码完整回归（无需模型）
已安装 Node 22+、npm 依赖及 Electron 后，运行：
```sh
npm ci
npm run install:electron
npm run lab:source -- ./lab-output
```
在无图形环境 Linux 使用 xvfb-run。Runner 顺序执行 typecheck、完整单元/集成测试、CLI demo、构建及 Playwright 桌面 E2E，分别记录退出码、耗时、日志及 Playwright trace ZIP 和窗口截图（正常关闭时保存，进程硬崩溃时可能无法获取完整轨迹）。便携包不包含源码或 Playwright 开发依赖，因此内置离线套件是核心业务烟测，不能替代完整源码 E2E。所有 E2E 使用 Demo 独立临时目录。

## 判定边界
- pass：对应断言通过，不代表完整产品无缺陷。fail：断言或运行失败。skip：预算不足。blocked：取消或服务端授权/限额中断。
- Live Model 正负例是合成实验，不能证明任意剧情的语义检测准确率。
- 写作质量：三命题原生、完整规则、Adaptive 各生成一个样本，匿名 ID。只验证产出与基础结构，不自动给文学评分；由独立评审进行盲评。单次样本不足以证明显著改进。
- 真实本机 Windows、真实模型、实际额度及用户文学体验仍需运行报告。故障注入模拟中断，不故意消耗额度制造429。

可选本机 Ollama 检索：先在项目配置填写真正的本地 embedding 模型，启动本机 Ollama，再手动勾选验收项。只发送合成测试语料，计入本地测试，不计入 OpenAI 请求。其命中结果与耗时会写入报告。

### 真实模型请求失败

SIWC 使用 Responses API 消息数组格式。报告保留错误阶段、HTTP 状态、服务错误码、参数、请求 ID、响应形状和有限脱敏诊断文本，不保存认证头或原始错误体。连接探针失败时后续模型测试标记为 blocked，避免重复发送不可用请求。可以单独选择连接测试（标准预算档中取消其余模型测试）进行一次请求复验。
