# Data and account handling

Novel Runtime is an independent local application, not an OpenAI product. Manuscripts, knowledge, project branches, tasks and drafts are stored in local SQLite databases. When the author explicitly requests a generation, compiled project excerpts, goal, draft and relevant Skill rules may be sent to OpenAI's public Responses API under the authorized ChatGPT account. The app provides no general-purpose API proxy, background requests, remote token transfer, automatic account rotation or paid API fallback. A task is bound to its account; resuming requires that account. Actual plan limits apply.

Credentials stay in the main process, encrypted using OS-protected storage. The app retains account registration metadata and a stable host ID; sign-out attempts server revocation before clearing local tokens. If revocation cannot be confirmed, disconnect the app in ChatGPT Settings > Usage. Account IDs remain distinct even when email addresses match. The local app does not publish manuscript data. CI uses synthetic data only. The demo mode uses separate storage and does not make model network calls.

See https://openai.com/policies/sign-in-with-chatgpt-terms/ and https://developers.openai.com/siwc/token-sharing-open-source.
