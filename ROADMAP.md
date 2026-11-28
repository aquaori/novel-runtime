# Roadmap

| Phase | Implementation | Acceptance |
|---|---|---|
| P0 | Official SIWC OAuth PKCE, dynamic registration, account vault, model discovery, streaming, refresh/revoke | Protocol/mock tests; real authorized login and eligible model inference still required |
| P1 | TypeScript core, LangGraph, Electron shell, SQLite stage journal, CI | Unit/integration and local demo E2E |
| P2 | Markdown/TXT knowledge ingestion, Chinese literal+FTS retrieval, context budgets, source IDs, portable canon backup | Deterministic retrieval and backup tests; semantic search not included |
| P3 | Evidence-backed event extraction, atomic canon commits, beliefs/foreshadowing/resource projections, revision guard, chapter-prefix branching | Replay, transaction and regression tests; real-model extraction quality still requires evaluation |
| P4 | Imported execution-layer Skill routing, adaptive/strict modes, optional deep reference, review and targeted revision | Fixture tests; actual Skill compatibility and literary outcomes require local real-model testing |
| P5 | Three-panel author workbench, streaming/cancellation, task recovery, manual manuscript intake, Windows portable packaging | Linux desktop E2E; Windows artifact and local sign-in acceptance tracked separately |
| P6 | Long-range synthetic fixture and anonymous writing benchmark prompt pack | Synthetic regression; actual blind literary evaluations on the application remain outstanding |

Native LangGraph checkpoints are not used for production persistence: the project maintains explicit durable stage results in SQLite, so a resumed task reuses completed stages. No background daemon or unattended generation.
