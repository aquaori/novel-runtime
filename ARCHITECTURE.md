# Architecture · 1.0 RC

## Runtime and authority

Electron main process owns SIWC, encrypted account vault, SQLite and filesystem. Renderer is sandboxed and uses allowlisted IPC only. Canon commits require author approval; the server response, model review and event extraction are untrusted proposals. The desktop UI does not hold access/refresh tokens. Demo storage is isolated.

One database per project branch. The pre-0.2 database remains the legacy project. New independent books use generated IDs and separate directories. Canon chapter text and evidence-bearing events are authoritative. Working copies, candidate revisions, stage journals and model usage are separate. Branch forks copy confirmed chapter prefixes; future canonical knowledge with explicit effective chapter is excluded. Backups contain approved chapters, events, knowledge and author metadata, not credentials, task logs, draft history, embeddings or Skill files.

## Context compilation

Required author documents, current outline, recent full chapters, latest event projections and historical chunk candidates are retrieved independently. Required facts cannot silently truncate. Persistent Chinese bigram FTS indexes 1200-character chunks with exact UTF-16 offsets into title+newline+body. Entity catalog expands aliases and one-hop authored dependencies. Optional local Ollama embeddings are cached per chunk/model, invalidated by edits, and combined with lexical results. There is no bundled embedding model; use a genuinely local model. Canon/proposed/planned/rejected and effective chapter control visibility. Planned information is labeled noncanonical.

Compilation applies character and o200k_base BPE text-token budgets; final request guard counts instructions plus serialized input and a framing allowance. This is not a guarantee of exact provider tokenization or context limit. Actual usage is recorded when returned. Retrieval trace explains sources, ranking and omissions. Desktop uses chapter/document metadata and lazy reads instead of serializing entire books.

## Canon consistency

Append-only approved events contain chapter, entity, kind, field, value, optional previousValue and exact source quote. Beliefs, resource, commitment and foreshadowing are distinct fields. Latest projection is updated in the same SQLite transaction; historical state is replayed from events. Author constraints support enum, numeric range, forbidden transition and required prior state. Rules validate proposed events, not all possible prose facts. Historical backfill validates original chapter and later preconditions, does not rewrite text. Existing events on a historical chapter cannot be silently replaced.

## Agent orchestration

LangGraph manages compile → plan → write → review → optional bounded repair → extract. Completed node outputs are journaled in SQLite and reused on resume. This is an explicit domain checkpoint implementation, not the framework-native SQLite checkpointer (no native addon dependency). Failed stages may need to repeat; a completed draft can be recovered into a working copy without canonizing it. Review accepts only grounded quotes; optional repairs may change only unique, reviewed spans and are accepted only if major issue count decreases in recheck. This is a heuristic, not proof of improved writing. Automatic repair is off by default. Multiple scene types can route Skill modules. Revisions still require user approval.

## UI and evaluations

Independent books/branches, volume boundaries, classified knowledge, chapter intake, editor working-copy autosave, local history and diff, author review, source inspector, historical state and event editing. The benchmark runner isolates synthetic tasks from the active novel and writes blind manuscripts plus private mapping, with bounded model calls. Real writing comparisons remain author-run. The 500-chapter regression checks retrieval, not actual 500-chapter generation.

## Author lifecycle and approvals

A typed outline DAG stores book, volume, arc, chapter and scene ranges. Author-approved changes are revision-checked and archived; current hierarchy enters generation as planned context. Copilot uses a bounded JSON protocol with explicit read-only tool dispatch. Mutating proposals are validated and committed atomically after author approval, with revision CAS. Initialization can bundle knowledge, entity and rule proposals. It does not autonomously rewrite manuscript. A writing-task proposal queues a goal for the author.

Historical single-chapter revisions archive the old manuscript/events, validate all replayed state preconditions and current graph evidence, rebuild indexes/projection atomically and mark subsequent chapters for explicit review. It refuses conflicting later states rather than silently deleting events. Restoring archived text is a new revision. Story graph is a distinct author-approved layer with explicit story time, location, causal DAG, information acquisition/use and foreshadow links. Unknown routes or missing knowledge records produce warnings; known contradictions produce errors. Optional draft graph extraction merges new annotations only, and chapter approval commits them together. Exact quote matching establishes provenance, not the truth of a semantic inference.

## Context and adaptive workflow

Approved chapter-range memories have source fingerprints and stale summaries are excluded. Optional context lanes reserve space for state and historical records, with shared preview/generation assembly. Quick mode omits model planning and review but still extracts events and requires author approval. Deep mode requests separate literary and continuity reviews from the selected model concurrently; the journal persists each result independently. These are separate inferences, not independent model families. Repair remains bounded and optional. Stage outputs and final approval state are journaled transactionally.

## Desktop author studio

Separate workspace for Copilot, outline, graph, rule metadata, memory, historical revisions and trace. Rich editor is an explicit Tiptap Markdown conversion with diff approval; raw Markdown remains authoritative and unsupported formatting can normalize. No network access from renderer. All filesystem/database/model actions use allowlisted IPC and main-process validation. The UI is an initial visual implementation, not an accessibility-audited final design.

## 1.0 closure

A historical revision batch accepts up to 50 chapters, verifies all resulting event preconditions and graph evidence against a prospective full history, and replaces chapters, indexes and projections in a single SQLite transaction. Original text, events and graph are archived. Direct rollback is restricted to the latest batch with unchanged graph and chapter bodies; it creates a new revision. Unedited downstream chapters enter the review queue.

Logical archive-v1 stores a fixed table/setting allowlist, including drafts, stage journals, versions, messages, proposals and Skill text. Book-v1 wraps all branches; restore targets a new branch or book. SQL is fixed and values bound. Account vault, absolute Skill source paths and derived vector/index caches are excluded. JSON archives are plaintext and limited to 100 MB.

Optional semantic verification checks exact quotes from both current manuscript and selected context; proposals remain advisory. Optional graph extraction and verification have independent persisted checkpoints and explicit call costs. One-call targeted revision uses a unique selected span with neighboring prose, saving only a working copy. Retrieval filters unavailable knowledge before ranking, reuses expanded query computation and suppresses exact duplicate optional text. Synthetic 1000-chapter test exercises retrieval and archive restoration, not real long-form inference.

## RC.3 state semantics and targeted acceptance

The event extractor receives an explicit projected confirmed-state snapshot (prior chapters only) and rule metadata, in addition to retrieved prose. `observedPreviousValue` is a model-proposed textual observation; `previousValue` is populated from the actual projected state, including earlier events in the same candidate. Unknown keys can be initialized; a conflicting observation on a known key is independently rejected. Existing persisted guards are never weakened. Explicitly transient state chains may be dropped only if not already known, not protected by a rule, and not part of a durable chain; unclassified legacy events are conservatively retained. Exact field identity and value equality still apply; semantic aliases require further author/model calibration. Snapshot size remains bounded by request budget.

Task length is resolved before creating a task, frozen into the effective config and candidate, and reused by audit. Explicit numeric ranges conflict-check against overrides; short-scene inference is a limited lexical heuristic, not general intent recognition. Lab case IDs form a stable allowlist; report import reads only known case metadata from ZIP/JSON, uses current model and fresh test fixtures, and records source run ID in the new report. It does not resume old model checkpoints.
