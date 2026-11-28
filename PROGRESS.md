# Progress · 0.5.0 release candidate

- Baseline cb1af87: 0.2 CI Linux and Windows succeeded.
- Roadmap docs/VISION-0.5.md; development stays on feat/foundation, PR #1 draft.
- 0.3–0.5 implementation spans outline, Copilot/proposals, historical revisions, story graph, memories, adaptive profiles, author studio, Tiptap and visual forms.
- CI 46188248369 (b852c65): typecheck, all 52 unit/integration tests, CLI demo and build passed. 2 of 3 desktop E2E passed; new integrated lifecycle E2E timed out waiting for the offline initialization proposal because its demo provider matched the old prompt. Corrected in release-candidate commit; final CI pending.
- Dependency lock derived from actual CI npm install (433 packages), restored npm ci. Version 0.5.0 marks the development candidate, not a signed or published release.
- Real SIWC generation, real local embeddings, literary evaluation and full Windows interactive acceptance remain unverified. Do not claim 1.0 or production-grade quality. Current backup excludes draft/version/chat/task history, and multi-chapter rewrite transactions are future work.
