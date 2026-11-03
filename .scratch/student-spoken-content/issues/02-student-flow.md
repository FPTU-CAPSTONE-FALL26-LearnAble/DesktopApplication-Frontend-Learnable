# Student flow announcements and Read aloud defaults

Status: ready-for-agent
Lifecycle: resolved
Blocked by: none
Spec: ../spec.md

Own desktop non-shared code only. Correct document language to English. Reset old persisted Read aloud On to Off with a versioned migration while preserving other settings and subsequent explicit opt-in. Avoid synthesized duplicate mutation records/stale speech. Audit sign-in, device checks, waiting/admission, questions, review/submission for competing focus/live speech; shared route hook/player changes belong to 01. Remove redundant desktop announcements where focus owns content, preserve gesture-only confirmation and urgent error/time warnings. Combine same-event device messages, keep routine saves/ticks quiet, announce connection/save state transitions sensibly. Native labels/checked state remain. Do not force English on genuine Vietnamese exam content.

Use TDD at approved rendered screen/action and settings/browser speech seams. Preserve unrelated .env and exam data. Mark Lifecycle resolved with validation evidence; commit code and ticket.

## Comments

- Implement-spec authorized 2026-11-03.

## Resolution

- English document language; version 1 migration resets legacy Read aloud consent while preserving theme/type scale and subsequent explicit opt-in. Browser speech reads focused entry/control context and changed live feedback only when enabled, honors content language, deduplicates mutation batches and cancels stale queued speech.
- Focus owns test-day and device entry context, question navigation and the submission receipt. Sign-in failures focus a single error summary even when submission began in the password field. Explicit repeat and gesture answer confirmation remain; camera success and unavailable hand input are one message.
- Initial Contents describes the exam duration; runtime no longer competes with admission focus. Urgent admission failures remain announced once and their readable description stays current. Query and sign-out failures use one accessible feedback path. Local storage errors use their recovery alert; repeated offline edits/retries stay quiet until a problem changes, and connection restoration is announced once. Ordinary saves/timer ticks remain silent; existing time-warning tests remain.
- Genuine Vietnamese fixture stems are tagged `vi`; displayed question/option wording and student names are preserved. Shared snapshot owns option language tagging and English-only visible language controls (ticket 01).

## Validation

- Red → green vertical slices at the approved rendered-screen/actions and persisted-settings/browser-speech seams: migration/re-opt-in, focus speech, delayed startup, newly rendered alerts, mutation deduplication, single entry context, sign-in failure with password focused, device combined notice, admission context/error transition, keyboard/gesture/receipt behavior, durable offline edits/restoration, local recovery errors, and real Providers query/sign-out feedback.
- Desktop suite after shared integration: 384 tests passed; only three known pre-existing secure-token-vault filesystem sandbox failures remained. Final integration validator will rerun with suitable filesystem permissions. The final admission-context slice then passed with all 24 test-day route checks.
- `npm run typecheck`, `npm run check:boundaries` and `npm run build` passed. Shared integration `9d2c840` merged before implementation completion; final shared integration tip will be merged before handoff.
- Real NVDA/Narrator listening remains required by the spec; automated checks establish event/focus behavior, not exact audible output. No exam-data reset or environment-file changes.
