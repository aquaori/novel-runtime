# Figma UI handoff / incremental implementation
Source: user-supplied Figma export 2026-11-29, 31 screen frames and one design foundation frame, plus original generated reference designs. 1600×900, 2× PNG. No mock novel content in production.
- Light palette: #F1F3F4 canvas, #F8F9FA panels, #DEE4E5 border, #55866F primary, #296B55 accent, #E3EFE9 selected, #F5EAE1 Canon, #FFF3E0 warning, #FBE9E7 danger. 44px title bar, 52px rail, 260px binder, 370px Copilot.
- Implemented first increment: binder layout, volume collapse, stats from real project, tabs, pinned read-only chapter, chapter context menu, command palette, local draft save shortcut, canonical revision bar, history comparison modes, settings navigation, shared light tokens and component styling.
- Not complete: precise Story Bible layouts, cross-chapter wizard, branch graph, six full settings pages, unified Copilot/Inspector contents, selection rewrite approval, seven context menu variants, all overlay and page visual checks. Chapter-specific Markdown export and safe chapter deletion require IPC; menu entries disabled. Keyboard search currently text matching, not pinyin.
- Unspecified designs: small windows, dark theme, empty/loading/error states, real account/provider/updater controls, font availability. Existing backend contracts retained.
- Verification: remote edits via connector. No local checkout or Electron run: local terminal tunnel unavailable, sandbox DNS blocked. CI required. No merge/release.

## Second implementation increment
- Story Bible navigation is grouped into a dedicated left column; history and branch entry share a separate group. Existing rail accessibility labels remain compatible with workflow checks.
- The local AI rewrite dialog displays original selection and generated diff, requires explicit acceptance, and rejects stale editor snapshots. Selection actions and source reference reading are wired to existing APIs.
- Copilot displays real pending proposals inside the conversation; document reference picker uses actual knowledge titles. Inspector state evidence table uses real prior/new values and quote matching, token bar uses actual estimates.
- Character profile uses real entity/relationship/appearance statistics (initial placeholder if no portrait field exists); long-term memory uses real digest and chapter coverage, not invented version identifiers.
- Atomic batch changes proceed through three real stages, and commit requires current validated payload and author approval. Existing batch test updated for the added confirmation stage.
- Linux CI installs Noto CJK to support screenshot inspection. Reference pane retains a fixed 270px width in this increment; branch lineage, model account quota UI, exact portrait metadata, finer settings pages and screenshot-level visual parity are not finished.

## Third implementation increment
- Six full-height settings areas replace the former three-category popup, with inline project configuration, real account/usage data, book management, Lab Runner and appearance preferences. The settings view now uses the standard desktop workspace rather than a native modal; update installation remains available from the title bar after returning to the writing workspace.
- Branch overview reads real counts and fork chapter from SQLite in read-only mode; new forks record parent branch and preserve it in archive settings. Old branches without recorded parent remain unknown.
- Chapter-specific Markdown export uses a save-file dialog and real canon data. Inspector has a fixed approval footer.
- The existing settings E2E assertion was updated for nonmodal navigation. Chapter deletion and further object menus still need safe handling; no destructive operation was enabled without backend guarantees.

## Fourth increment
- All seven context-menu surfaces now have real actions: chapters, draft, volume, selection, plan, knowledge/entity and editor tabs. The volume form respects contiguous boundaries, and tab-closing refuses unsaved edits. Directly approved chapter save uses a distinct confirmation. Branch management has its own history workspace and real persisted lineage metadata for new forks.
- Safe removal is restricted to the final chapter and blocked by active drafts/tasks, pending proposals, graph evidence or affected revision batches. A full logical branch backup is created before mutation; previous chapter/state replay and search indexes are updated atomically. Inactive non-main branches and inactive non-legacy projects can be archived (recoverable JSON plus original SQLite/directory). No original files are permanently deleted by those actions.
- Knowledge document filters, user-confirmed archive flows, visible keyboard shortcuts, adjustable reference split and a focus exit capsule are implemented. Command filtering is normalized keyword/subsequence matching; complete phonetic/pinyin search and richer typed entity fields remain gaps.

### Integration after the fourth increment
- Consolidated the 608px Inspector into one scroll surface; Copilot stays 370px at the design resolution. Wired original-text location and draft evidence seeding, proposal diff review, full-height grouped navigation, and a standalone portable artifact. CI captures named real Electron screenshots at the handoff canvas size. The frame screenshots are actual runtime states, not the exported mockup images.

- Added direct command targets for entity IDs and outline nodes, read-only pinned outline and entity references, actual character document and committed state dossier, chapter review filtering and volume expand/collapse. The author-facing data remains sourced from the actual project; no Figma example novel is written into production.
