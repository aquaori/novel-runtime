# Novel Runtime

本地优先的长篇中文小说创作 Harness。TypeScript / LangGraph / SQLite / Electron / React。

## Run locally
- Node.js 22+, npm install
- npm run typecheck && npm test
- npm start (builds and opens the desktop workbench)
- Import the unpacked novel-writing Skill directory (SKILL.md and references/).
- Enter canon documents, connect an eligible ChatGPT account, choose a listed model, set chapter goal and retrieval terms.
- Review the draft, evidence-backed proposed events and audit before committing. Edit and re-extract if needed. Interrupted tasks can resume at completed stage boundaries.

No credentials are needed for the mock tests. Actual SIWC access and writing quality need a local account test. Credentials are encrypted with OS facilities; no login in CI. See PRIVACY.md, ARCHITECTURE.md, ROADMAP.md, PROGRESS.md.
