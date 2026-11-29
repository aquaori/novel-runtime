# Novel Runtime 0.2 — long-form production
Goal: author-controlled, local-first fiction workspace for 500–1000 chapters, multiple independent books and alternate plot branches. No automatic publishing or silent canon changes. Desktop remains the target.

## Work packages
- NR-21 Context: paragraph chunks with source offsets, Chinese lexical retrieval + authored entity aliases/dependency links, explicit context priorities and budget/omission diagnostics. Add token-estimate budget alongside character cap; never claim exact GPT token counts.
- NR-22 Canon: incremental latest-event view, historical queries, author-defined transition/resource invariants, provenance and migration tests. Ambiguous semantic conflicts require author judgment.
- NR-23 Workflow: structured evidence-based literary/continuity review, optional bounded targeted repair loop, durable intermediate results, actual usage telemetry, no automatic retries on quota failure.
- NR-24 Projects: isolate books and branches, volume metadata, import existing chapter sequences with explicit confirmation, state and foreshadowing inspection, safe backup.
- NR-25 Editor: persistent working copy separate from approved candidate, diff and revision history, local paragraph edits, clear validation and inspection UX.
- NR-26 Evaluation: 500-chapter fixture, adversarial evidence and state tests, expanded E2E, CI build, dependency reproducibility where tooling permits.
- NR-27 Future research: local embeddings and semantic reranking, typed time/space inference, multi-agent comparison, tokenizer calibration, full UI/accessibility audit, live benchmark.
Acceptance gates: automated test/desktop build/Windows package plus real author login (reported successful), model discovery (reported successful), actual SIWC inference and writing evaluations (blocked by account quota). Keep PR draft pending live acceptance. No phone version.
