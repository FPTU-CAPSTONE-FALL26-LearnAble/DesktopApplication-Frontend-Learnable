# Shared speech and temporary English policy

Status: ready-for-agent
Lifecycle: resolved
Blocked by: none
Spec: ../spec.md

Correct shared focus/live speech duplication and question/radio semantics. Question entry must expose position and stem once without redundant named regions; options retain native feedback. Quiet successful SaveStatus updates. Preserve gesture feedback at desktop seam. Edit canonical shared UI in a web worktree based on desktop .ui-sync.json sourceCommit (2446065), review then synchronize through script; never hand edit desktop shared snapshot. Preserve richer player and all shared files. Disable Vietnamese language/voice choices visibly, retain code/translations; inspect relevant student accessibility feature in that canonical checkout. Do not add unrelated desktop selectors. Desktop flow and a11y settings are owned by ticket 02.

Use TDD at user-approved rendered screen/action and language-control seams. Test app behavior, not actual external speech. Run relevant web/shared checks and desktop sync integrity. Commit canonical web changes on a companion branch, record commit and sync provenance. Mark Lifecycle resolved with evidence when done; keep triage Status vocabulary intact.

## Comments

- Implement-spec authorized 2026-11-03.

## Implementation evidence

- Canonical companion branch: `fix/student-spoken-content` in `spoken-web`, based on `.ui-sync.json` source `2446065`. Commit `df6e5a0` first reconciles the 17 differing desktop shared files so richer player APIs, locking, stable option IDs, keyboard behavior and tokens survive synchronization. Speech change commit: `a35bc31920cc67bcd862ad23eed702c8d52b767a`.
- Synced with `npm run sync:ui -- D:/Study/2026_Fall/SEP490/.worktrees/spoken-web`; manifest records that source commit and tree hash `621fc52caed033489196ce0ef48f2ebff67b8e6d00794e257e09e33b3c159821`. No desktop shared file was hand edited.
- Focused question headings name position and stem once; question regions/groups no longer repeat the stem. Native radio/checkbox/select feedback carries selection state without a duplicate live announcement. The compact exam shell also focuses changed questions. Gesture speech remains the desktop host's responsibility.
- Route entry uses heading focus, with live fallback only when no heading exists. Optional `entryDescription` lets admission context accompany first Contents focus and disappears after leaving Contents.
- SaveStatus was already silent; regression coverage preserves readable Saving/Saved text without live announcements. Vietnamese content language metadata remains on stems/options, and UI controls inherit English. Canonical student voice settings visibly disable Vietnamese voices, normalize saved Vietnamese preferences to an available English voice, preview English and save the English URI. Vietnamese enumeration and translation entries remain available in source.
- Red/green tracers failed on missing combined question name and duplicate selection speech; on focus plus route live speech; on missing admission description; and on saved Vietnamese selection. Each passes after its corresponding implementation. Tests observe rendered screens/actions, live-region output, persisted settings and browser speech/API boundaries; they do not certify external screen-reader output.
- Canonical full suite: 38 files, 180 tests passed. Production build passed. New test files pass ESLint. Full lint reports 672 errors and 1 warning; an ESLint API comparison of every modified existing TS/TSX file against reconciled baseline `df6e5a0`, using the same file paths/configuration, reports identical diagnostics (71 errors before/after across touched files). Full UI check still fails pre-existing demo literal colors and `styles/index.css` color `#16306e`; a detached baseline check reproduces them.
- Desktop synced shared suite: 14 files, 72 tests passed; typecheck and `sync:check` passed. Student desktop flow changes and external screen-reader listening verification are tracked separately.