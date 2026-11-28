# Architecture

ModelProvider abstracts inference from workflow. Context Compiler consumes explicit required records and ranked optional records within a caller-defined budget. Character, world and event references remain visible to the caller. A conservative character-count estimate is not a model tokenizer.

Narrative State is distinct from LangGraph execution state. Events have unique IDs, chapter numbers and source references; projections are rebuilt from confirmed events. No drafts become canon automatically.

LangGraph controls planning inputs, drafting, review and author interrupt. A checkpoint resumes a pending approval; production durable storage and atomic persistence remain separate tasks. The current graph uses an in-memory checkpointer and a demo provider.

Future desktop renderer is untrusted: narrow IPC, no credentials, filesystem or unrestricted network access. SQLite is planned for durable records and retrieval, Markdown for human-readable canonical chapters. No duplicate authority between the two.
