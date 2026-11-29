# Privacy and account handling

Novel Runtime is an independent local application, not an OpenAI product. Local SQLite stores manuscripts, knowledge, project branches, task journals, working copies, candidate history, local vector index and model-usage records. These are not encrypted by default. Keep backups on trusted storage. Account credentials use OS-protected storage in the Electron main process, not renderer or repository.

Only explicit model actions send the selected context, task, manuscript excerpts and applicable Skill instructions to OpenAI's official Responses API. Benchmarks do not include current novel knowledge, and use synthetic fixed prompts. No general-purpose proxy, automatic account switching, paid API fallback or quota bypass. Account selection is explicit; resume uses original registered account. Actual limits apply. Sign-out attempts revocation; use ChatGPT Settings > Usage if not confirmed.

Optional local semantic indexing is off by default. When the author enables it and requests indexing/query, manuscript chunks or queries are sent to the configured Ollama instance at 127.0.0.1:11434. The app refuses names containing cloud, but cannot prove how a separately installed local service handles text; use a genuinely local model. No remote embedding endpoint configured.

Project backups are plain JSON and include confirmed text, events, knowledge and author settings, not account credentials or vector data. Demo uses separate storage and simulated model responses. CI uses synthetic text only. No publication without author action.

https://openai.com/policies/sign-in-with-chatgpt-terms/
https://developers.openai.com/siwc/token-sharing-open-source

0.5 also stores project-scoped Copilot conversations, proposals, story annotations, outline and manuscript revision history, and confirmed summaries in local SQLite. Explicit Copilot/initialization/summary/graph actions send the selected project excerpts and relevant conversation/tool results to the selected OpenAI model. The rich-text editor is local; no external rendering service. Confirmed-project export does not include account credentials or conversation/task/version history. Model-generated changes remain proposals until author confirmation.

1.0 RC full archives include private working copies, task inputs/results, conversation history and Skill text. They are plain JSON; keep them on trusted storage. Account access/refresh tokens and credential vault are not exported. Existing projects are not overwritten on import. Source Skill directory paths and embedding cache are not restored. Optional verification/extraction and quick edits send only their selected request context to the configured OpenAI model. No independent security audit has been completed.

Lab Runner uses a separate synthetic database and never reads the active novel text or includes account credentials in reports. Live testing is explicitly initiated and uses the selected account; enabling the benchmark optionally sends standard imported Skill modules, not deep reference files. Reports contain synthetic text, model outputs and diagnostics, are saved locally, and are not automatically uploaded. Source-run E2E traces contain demo text, not user manuscripts.
