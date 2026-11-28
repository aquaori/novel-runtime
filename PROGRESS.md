# Progress

Initial CI: 4/5 tests passed, typecheck passed; fixed LangGraph node/state collision in c5b5d0e. Added transactional SQLite state, Chinese retrieval, draft approval and evidence checks.
This iteration adds a desktop workbench, official documented loopback OAuth/PKCE plus ID-token verification and model discovery, OS-encrypted credential persistence, a LangGraph plan/write/review/extract pipeline and a 100-chapter retrieval fixture. CI and real sign-in not verified yet.
Remaining: secure reauthorization/revocation/account management UI, real account/plan eligibility and inference acceptance; persistent graph checkpoints, retry/revision orchestration, full Skill import, richer narrative semantics and branching, UI E2E, installer packaging and real writing evaluations. No credentials in repo. The baseline rules are starter rules, not the original Skill.
