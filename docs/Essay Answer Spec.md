# Essay Answer Spec — Desktop Exam Player

Nov 25, 2026 · @Duy Phạm · v1 (draft)

Sources: Report 3 SRS (UC-14, SCR-23, SCR-24, BR-14, BR-15, BR-19, BR-21, NFR 4.1 user interfaces), backend `main` at 2026-11-23, desktop `refactor/split-attempt-route` at `8121a57`, and the Coding Workspace Spec (how Coding answers were added).

## 1. Problem

The backend accepts and stores Essay answers. The desktop app does not:

- `unsupportedQuestionTypes` (`renderer/features/exam-taking/adapters/attemptSnapshot.ts`) lists every Essay question as unsupported. **A paper with even one Essay question cannot be taken on desktop at all.**
- The answer contract, the answer journal and the attempt-answers machine handle only Single, Multiple and Coding.

The shared player already draws an `essay` question (`TextAreaQuestion`, synced from web). What's missing is everything between that component and the backend.

## 2. Scope

**In this phase**

- UC-14 Answer essay question on the desktop exam (SCR-23 → SCR-24), for both answer formats:
  - `Text`: English writing.
  - `PlantUml`: PlantUML source typed as text.
- Auto-save through the existing answer journal, the same way as selections and code (BR-15).
- Word count, and the word limit where the question has one.
- Listing Essay questions on the review screen, and submitting them.

**Not in this phase**

- PlantUML preview or rendering. The student types source; nothing is drawn.
- PlantUML auto-grading (BR-21). It is a backend gap; see section 8.
- Rich text, file upload, spell check.
- Practice review and released results for essays (UC-21, UC-23).
- Web practice essays (SCR-12). Web does not answer essays against the backend either; it can reuse this contract later.

## 3. Backend contract (as built)

Save, final answer and the snapshot's saved answers all use the same answer object:

```json
{ "kind": "Essay", "text": "…" }
```

| Rule | Backend behaviour | Source |
|---|---|---|
| `text` | Required, non-null. `""` is allowed. | `AnswerPayloadRequestModelValidator`, `ExamAttemptService.Answers.cs:80` |
| Length | ≤ 100,000 characters (C# `string.Length`, i.e. UTF-16 code units, the same as JS `String.length`). | `ExamAttemptService.MaxEssayLength` |
| `selectedOptionIds`, `sourceCode`, `languageCode` | Must be absent/`null`. | same |
| `maxWords` | Sent on the question; **not enforced** on save or submit. | `StudentQuestionDto` |
| `answerFormat` | `"Text"` or `"PlantUml"` on Essay questions, `null` otherwise. PlantUml questions never have `maxWords`. | `EssayAnswerFormats` |
| Whitespace | Stored exactly as sent. Not trimmed or normalised. | `Normalize` only sorts option IDs |
| Grading | Never automatic. `ExamGradingEngine` returns `null`; the lecturer grades with `{ score, feedback }`. | `ExamGradingEngine.cs` |

The snapshot schema in `shared/contracts/attempt.ts` already accepts saved Essay answers (`text` non-null, no options). Only the outgoing payload schema refuses them.

## 4. Decisions

| # | Decision |
|---|---|
| E1 | **The text is sent exactly as typed.** No trimming or normalisation. The backend doesn't normalise either, and the answer digest on the receipt covers it byte for byte. |
| E2 | **Clearing an essay saves `""`**, like an emptied program. A question whose text was never saved is dropped with no request, same as now. |
| E3 | **"Answered" means the trimmed text is non-empty.** This matches `TextAreaQuestion`'s `hasAnswer`. Whitespace-only text is still saved (E1) but counts as unanswered in the question list and on review. |
| E4 | **The word limit is soft.** Typing past `maxWords` is never blocked, because blocking would lose the student's work and the backend accepts it anyway. The count turns into a warning and is announced once when the limit is crossed (section 6). |
| E5 | **The 100,000-character cap is hard.** Input beyond it is refused at the field and announced, never sent; otherwise the backend rejects the save with `INVALID_ANSWER` and the journal goes to `recovery-required`. |
| E6 | **Saves are debounced in the desktop host: 1 s after the last keystroke** (the same as `CodingWorkspace`'s `SAVE_DELAY_MS`). They are also flushed on blur, question change, opening review or submit, and unmount. The field is fed from local state so typing never waits on the journal. |
| E7 | **One field for both formats.** PlantUml gets its own label ("Write your PlantUML code") and title in the contents table. It shows no word count, since such questions have no `maxWords`, and a line count instead. Monospace and line numbers are a synced-UI follow-up (section 7). |
| E8 | **Gestures don't apply to Essay questions** (BR-19). The gesture target ignores them, as it does Coding. |
| E9 | **Text keys stay native inside the field.** The exam player does not wire the BR-19 keymap today. If it is wired later, Ctrl+←/→ (word jump) and Ctrl+1…5 must not be captured while the essay field has focus. Ctrl+Shift+Enter (submit exam) may still be captured. |

## 5. Desktop changes

Paths are under `DesktopApplication-Frontend-Learnable/src`. Nothing in a `SYNCED FROM learnable-web` file is edited in this repo.

### 5.1 Contract and domain — `shared/domain/attempt.ts`, `shared/contracts/attempt.ts`

- Add `EssayAnswer { kind: "Essay"; text: string }` to `AnswerPayload`, and remove the "Essay answers are not supported" comments.
- Add `ESSAY_TEXT_MAX = 100_000` and `essayAnswerSchema = z.object({ kind: z.literal("Essay"), text: z.string().max(ESSAY_TEXT_MAX) }).strict()`, and include it in `answerPayloadSchema`. `submissionRequestSchema` picks it up from there.

### 5.2 Answer journal — `renderer/features/exam-taking/persistence/backendAnswerStorage.ts`

- Add `text?: string` (≤ `ESSAY_TEXT_MAX`) to the `accepted` and `draft` sides. A side holds a selection, `code` or `text`, never two of them; extend the "code and selection" check to cover all three.
- Extend `AnswerValue` with `{ text: string }`, and add an `isText` guard. Update `sideValue`, `payloadValue`, `sideFields` and `sameValue` to handle it.
- `isUnanswered({ text })` is `text === ""`. This is the journal's question ("has anything been saved?"); E3's trimmed check is only for display.
- **Bump the record to `version: 3`.** `upgrade` maps v1 → v2 → v3 unchanged, because v2 had no text. A v3 record read by an older build fails validation and goes to `recovery-required` instead of being misread.
- **Storage size.** One essay can be stored up to three times (accepted, draft, pending), and `localStorage` is about 5 MB per origin. A paper with several long essays could hit the quota. Quota errors already land in `storage-error` with a retry, but that stops saving. Measure the worst case (section 9, T9) before release. If it is too tight, store `pending.answer.text` only when it differs from `draft.text`. Moving the journal to IndexedDB is a separate task.

### 5.3 Attempt answers — `renderer/features/exam-taking/machine/attemptAnswers.ts`

- `AnswerKind` gains `"Essay"`. `createAnswerOperation` builds `{ kind: "Essay", text }`.
- `acceptable` for Essay: a text value of at most `ESSAY_TEXT_MAX` characters, or an empty selection (nothing saved yet).
- `acceptedBaseline` reads `answer.text` for Essay answers.
- `publish` puts the essay's text in `answers`. As with code, an empty value is left out.
- New `setText(questionId, text)`. `""` clears; unchanged text is not sent again (as for code). `clear()` on an Essay routes to `setText(id, "")`.
- `prepareFinalAnswers` needs no change once the host has flushed (5.5).

### 5.4 Adapters

- `adapters/attemptSnapshot.ts`:
  - Drop Essay from `unsupportedQuestionTypes`.
  - `toExamQuestion` maps Essay to `{ kind: "essay", stem, options: [], essay: { format, maxWords } }`, with `format` defaulting to `"Text"`.
- `shared/domain/exam.ts`: add `"essay"` to `ExamQuestion.kind`, and add `essay?: { format: "Text" | "PlantUml"; maxWords: number | null }`.
- `adapters/assessmentPlayer.ts`:
  - Map to `PlayerQuestion { kind: "essay", title: Essay | PlantUML }`.
  - An Essay answer is valid when it is a string.
  - `toExamAnswer` returns `{ questionId, text }`.
- `components/ExamAssessmentPlayer.tsx`: add an `onTextChange?(questionId, text)` prop, routed the way `onCodeChange` is. Without it, an essay change is refused.

### 5.5 Host — `renderer/features/exam-taking/routes/BackendAttemptRoute.tsx`

- Add a `useEssayDraft` hook that holds each essay's live text, feeds it to the player, and implements E6's debounce and flush points.
- The submit path calls `flush()` before `submission.request()`. Otherwise up to 1 s of typing is lost.
- Pass `onTextChange` and keep the gesture target free of Essay questions (E8).

### 5.6 Strings — `renderer/features/exam-taking/strings`

Add strings for:
- the Essay and PlantUML titles, and the PlantUML label;
- the word count with a limit ("312 of 1,000 words"), and over the limit ("1,050 words — 50 over the 1,000-word limit");
- the line count;
- the character-cap notice.

## 6. Accessibility (SCR-24, NFR 4.1)

- **Label and help.** The field has a visible label. The word limit, when there is one, is part of its accessible description, not just nearby text.
- **Counts on demand.** **Ctrl+Shift+L** in the field speaks "N words, M lines" (plus the limit, when there is one) through the announcer. It's the same key as the code editor's status line. No live region updates on each keystroke.
- **Limit crossed.** One polite announcement when the count first goes over `maxWords`, and one when it comes back under. Nothing while it stays over.
- **Character cap.** One assertive announcement when input is refused at 100,000 characters.
- **Save status.** No new announcements. The existing save status and offline notice cover essays.
- **Testing.** Test with NVDA and Narrator. Typing, word and line navigation, and selection all behave like a plain multi-line field; nothing is intercepted except Ctrl+Shift+L.

## 7. Synced-UI follow-ups (web repo, then `pnpm sync:ui`)

These are needed for SCR-24 in full but don't block 5.1–5.6:

1. `TextAreaQuestion`: accept a `description` and a `maxWords` warning state, so E4's count isn't only drawn in the host.
2. `TextAreaQuestion`: a `monospace` / `showLineCount` variant for PlantUml (E7).
3. Ctrl+Shift+L on the field, if it should live in the shared pattern instead of the desktop host.
4. `answerState` (assessment-player-types): count a whitespace-only essay as unanswered, so the contents table and review follow E3.

Until then, the host passes `label` (already supported) and draws its own count line next to the field.

### 7.1 Implementation notes (branch `feat/essay-answers`)

Until the follow-ups above land, the desktop works within what the synced field offers:

- **Word limit and PlantUML hint** are appended to the question text ("Word limit: 500 words.", "Write your PlantUML code in the field below. It is not drawn."), so they are read with the question heading, not as the field's description.
- **Count line** ("312 of 500 words", or "N lines" for PlantUML) is drawn in the player's `feedback` slot by `useEssayDraft`, not beside the field. A Text essay with no limit only shows the field's own word count.
- **Character cap**: pasted or typed text past 100,000 characters is cut at the cap (never splitting a surrogate pair), with one assertive announcement.
- **E3 not fully met**: the contents table and review count an answer through the synced `answerState`, so whitespace-only text shows as answered there. The field's Reset button does follow E3. This needs a synced-UI change (follow-up 4).
- The field's label is still "Write your essay" for PlantUML (follow-up 2).

## 8. Backend and SRS gaps

| Gap | Impact | Who |
|---|---|---|
| No PlantUML auto-grader. The SRS (BR-14, BR-21, UC-33) says PlantUML answers are auto-graded; the backend grades no essays automatically. | Every PlantUML answer waits for a lecturer, and results can't be released until it's graded (BR-07). | Backend, or update the SRS |
| `maxWords` not enforced. | Consistent with E4. Note it in the SRS so graders know the limit is advisory. | SRS |
| SRS "local encrypted cache" (auto-save feature 4). | The journal is plain `localStorage`, as it is for every answer type today. Not made worse here. | Separate task |

## 9. Tests

| # | Test |
|---|---|
| T1 | Contract: the Essay payload is accepted; `text: null`, extra fields, and 100,001 characters are rejected. |
| T2 | Journal: an essay text round-trips; a v2 record upgrades to v3; a side holding both text and a selection is refused. |
| T3 | Machine: typing → one save with `{ kind: "Essay", text }`, and the revision moves on; editing while a save is in flight sends only the newest text afterwards. |
| T4 | Machine: clearing saved text sends `""`; clearing text that was never saved sends nothing. |
| T5 | Machine: unchanged text is not resent; whitespace-only text is saved but shows as unanswered. |
| T6 | Recovery: an outage mid-essay keeps typing, and the journal holds the text; after reconnecting, the pending operation is reconciled and resent. A conflict keeps the local text. |
| T7 | Host: the debounce fires after 1 s, and on blur, Next, review and submit; submitting straight after typing includes the last keystroke. |
| T8 | Adapter: a paper with Essay questions (Text and PlantUml) opens; the gesture target skips them. |
| T9 | Storage: the worst case (e.g. 5 essays × 100,000 characters, with draft and pending) under the `localStorage` quota, or `storage-error` shown and recoverable. |
| T10 | End to end against the backend: save, reload, submit; the receipt's digest matches; the lecturer grading view shows the text exactly as typed. |
| T11 | Manual (NVDA, Narrator): items in section 6. |

## 10. Open questions

1. **Word counting.** The field counts whitespace-separated tokens. Is that the rule graders use for `maxWords`, or should hyphenated and punctuated words count differently?
2. **PlantUml without preview.** Is typed source with no rendering acceptable for the exam, or is a read-only preview expected later?
3. **Debounce length.** 1 s matches Coding. Long essays make each journal write bigger, so does that need to be longer?
4. **Over-limit answers.** Should the review screen flag them before submit, or only the counter on the question?
