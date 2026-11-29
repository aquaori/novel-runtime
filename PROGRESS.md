# Progress · 1.0.0-rc.1

- 0.5 baseline 001aa05: Linux tests and Windows package succeeded (CI 46188546151).
- Functional closure plan: docs/RELEASE-1.0.md. Work on feat/foundation, draft PR #1.
- Implemented cross-chapter atomic revision and rollback, full branch/book archives, double-evidence semantic proposals, optional journaled graph/semantic stages, retrieval eligibility and deduplication, quick passage editing, onboarding/shortcuts, synthetic 1000-chapter restoration and desktop E2E.
- Earlier CI 46208206134 passed before the final book archive and rollback additions. Final RC CI must be checked before use; no formal release or signed package claimed.
- Real account inference, literary quality, embedding behavior, Windows local use, independent security/accessibility audit and signed distribution are release gates.

## Local acceptance extension

- RC.1 baseline CI 46208622160: Linux and Windows succeeded. Lab Runner adds packaged synthetic offline checks, opt-in real-account inference, hard request cap, structured report, separate blind samples and source regression command with traces. Actual Windows account-run report is still required; mocked CI does not establish live inference or literary quality.

## RC.3

- Real RC.2 run 27222984: 15/16 passed, live-harness blocked by initial-state preconditions. Fix separates observed previous values from confirmed database guards and passes explicit state snapshot to extraction. Durable events prioritized; only explicitly transient unknown unprotected state chains may be excluded.
- Per-task length presets/explicit ranges, frozen candidate budget and consistent audit; range conflicts rejected before generation.
- Historical ZIP/JSON import, exact case selection, source run lineage and direct failure findings. Regression fixture derived from actual five synthetic extraction events. Real model revalidation remains required.

## RC.4 update infrastructure

NSIS + portable builds, signed manifest verification, channels, background download/explicit installation, SQLite snapshots and trusted-main release workflow. Release keys must be configured by owner. No release-to-release real Windows update has yet been verified.

## Desktop writing workspace

- Chapter selection opens an editable manuscript. The directory add action opens the next working chapter and focuses its title. Rich text, Markdown, reading view, and find share the manuscript header with the chapter path and Save. The title and prose occupy the writing surface.
- Manual edits and applied AI edits both save through the same author-approved chapter operation. Existing chapters retain version history. Direct edits preserve grounded state and only add downstream review when stored narrative state changes.
- Both sidebars support pointer and keyboard resizing and remember their widths. The writing assistant stays beside the manuscript and uses the selected model from the account catalog. Outline creation supports cancellation and workspace pages return to the current manuscript.
- Application confirmations use the shared dialog, including chapter import and Lab Runner approval. Windows caption controls receive the modal shade and disabled state through the main process.
- Verified build, typecheck, 89 unit tests, and Chromium renderer smoke tests with a mocked bridge at 1280 and 420 pixels. Smoke checks covered same-row toolbar geometry, inline editing, direct manual and AI saves, width persistence, outline cancellation, version navigation, and modal state. The native Electron suite was blocked at process launch in this environment. Real model and native Windows control behavior remain to be verified.
- Fixed a startup race where the assistant mounted while model discovery held the task lock. Assistant and studio snapshots now use authenticated synchronous reads. Verified both snapshots during an active Lab task using a mocked Electron bridge and real SQLite, including rejection of an untrusted frame and a concurrent write. Build, typecheck, and 89 unit tests passed. Native Electron E2E still stopped at process launch.


## Figma UI redesign branch

First incremental implementation. See `docs/FIGMA_UI_HANDOFF.md` for verified source coverage, unresolved screens, and validation blockers. Remote edits only; CI required before acceptance.

- Figma UI redesign second increment: grouped Story Bible and history navigation; source-aware split reading; local rewrite review; in-chat proposal cards, Inspector evidence table, actual character and memory details, and three-stage atomic revision with validated payload. CI installs Noto CJK for Chinese screenshots. See docs/FIGMA_UI_HANDOFF.md for remaining design gaps.

- UI redesign continuation: full-height six-section settings, safe chapter/branch/project archive workflows, seven context-menu surfaces, unified Inspector and proposal review, named Electron visual screenshots and portable-only CI artifact on `feat/figma-ui-redesign`. Main/release untouched. See `docs/FIGMA_UI_HANDOFF.md` for design mapping and limitations.

- Figma UI handoff: consolidated workspace layouts, real references, pinyin/initial command matching, named Electron screenshots, portable-only CI artifact. See docs/FIGMA_UI_HANDOFF.md for implementation and verification scope.
