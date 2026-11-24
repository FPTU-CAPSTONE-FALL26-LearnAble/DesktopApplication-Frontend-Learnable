# Desktop and backend seam audit: session renewal, entry, refusals and contract tolerance

Status: ready-for-agent
Published: 2026-11-13
Projects: LearnAble Desktop (changes) and LearnAble backend (new provider tests only; no production change)
Backend reference: `origin/main` at `6a3518e`, which is what the test server runs. `dev` lags it.
Test seams: confirmed by the user on 2026-11-13
Supersedes nothing; builds on `desktop-backend-contract-alignment` and ADRs 0006, 0007, 0009 and 0011.

## Problem Statement

A student sits a timed exam on the desktop client. The core calls (sign-in, schedule discovery, entry status, starting and reading an attempt, saving answers, submitting) already match the backend field for field. An audit of every other seam found places where a real exam would fail or mislead the student:

- **The sign-in expires mid-exam.** The access token lasts 15 minutes by default with no clock tolerance. The desktop discards the refresh token it receives at sign-in and never renews, so the first request after expiry is refused and the student is dropped to the sign-in screen while the deadline keeps running.
- **An absent student sees a generic error.** The exam service reports an `Absent` entry state that the desktop does not know, so the whole entry status fails to load. A lecturer can reverse an absence, but the desktop gives the student no way to recover without restarting.
- **Every start refusal looks like an outage.** The exam service explains why it will not start an attempt (room not open, not checked in, seat has no camera, outside the entry window, exam misconfigured). The desktop discards the reason and shows "unavailable" for all of them. A blind student cannot tell whether to wait, ask the invigilator, or give up.
- **One multiple-response question locks out a whole paper.** The exam service accepts single-choice, multiple-response and essay answers. The desktop refuses any paper that is not entirely single-choice, and it cannot clear a single-choice answer once chosen.
- **A routine backend release can break a running exam.** Attempt responses are parsed so strictly that one new field makes every attempt unloadable.
- **A student who must change their password is stuck.** The desktop detects the state and stops, with no way to change the password inside the app.
- **The desktop calls routes that do not exist.** The legacy enrollment and exam-session flow, the enrollment WebSocket, and the gesture and proctoring event logs have no backend counterpart. The event logs fail silently on every gesture and camera change, while the interface implies staff can see them.
- **Profile settings are ignored.** A student's saved accessibility preferences and the university's gesture configuration exist on the exam service but the desktop uses its own hardcoded values.
- **The desktop cannot talk to the test server from the main process.** Main requires HTTPS; the test server is HTTP only. Main-owned calls therefore fail against it, and a relative API root fails with no clear message.

## Solution

Make the desktop honour the exam service's real behaviour at every seam, and remove what the exam service does not offer.

From the student's perspective:

- Their sign-in renews itself silently for the whole exam. If renewal cannot reach the exam service, they keep answering and their work is kept on the device. If the exam service refuses renewal, answering pauses and they sign in again as the same student without leaving the exam.
- If they are marked absent, they hear the exam service's explanation and are told to contact the invigilator. If the lecturer reverses it, they move on automatically.
- If the exam cannot start, they are told which of three things to do: wait, see the invigilator, or report that the exam itself has a problem.
- They can answer multiple-response questions and clear a single-choice answer.
- If their account requires a password change, they change it in the app and sign in again.
- The player starts with the speech rate, text size, zoom, contrast and audio feedback saved on their profile, and gesture input follows what their university configured.
- Nothing in the interface claims that staff can see events that are only recorded on their computer.

## User Stories

### Staying signed in

1. As a student, I want my sign-in to renew itself during an exam, so that I am never signed out while the deadline is running.
2. As a student, I want renewal to happen before my sign-in expires, so that I never see a failed save caused by expiry.
3. As a student, I want a request that was refused for expiry to be retried once after renewal, so that a save made at the moment of expiry still succeeds.
4. As a student, I want only one renewal to happen at a time, so that two parts of the app cannot invalidate each other's sign-in.
5. As a student, I want my renewed sign-in stored immediately, so that a crash right after renewal is unlikely to sign me out.
6. As a student, I want to stay signed in between exam days if I use the app at least weekly, so that I do not re-enter my password unnecessarily.
7. As a student, I want my long-lived credential kept out of the exam window, so that a compromised page cannot take it.
8. As a student, I want sign-out to end my sign-in on the exam service as well as on my computer, so that my session cannot be reused.
9. As a student, I want sign-out to complete on my computer even when the exam service is unreachable, so that I am never stuck signed in.

### When renewal fails

10. As a student in an attempt, I want to keep answering when renewal cannot reach the exam service, so that a network fault does not cost me exam time.
11. As a student in an attempt, I want my answers kept on my computer while the exam service is unreachable, so that they are sent when it returns.
12. As a student in an attempt, I want renewal retried automatically, so that I do not have to act when the network recovers.
13. As a student in an attempt, I want answering paused with a clear spoken explanation when the exam service refuses renewal, so that I know I must sign in again.
14. As a student in an attempt, I want to sign in again without leaving the exam screen, so that I do not repeat pre-flight and admission.
15. As a student in an attempt, I want my retained answers sent after I sign in again, so that nothing I typed is lost.
16. As a student in an attempt, I want a different account rejected at the re-sign-in prompt, so that nobody else can take over my attempt.
17. As a student in an attempt, I want the deadline shown truthfully while answering is paused, so that I know how much time remains.
18. As a student outside an attempt, I want a refused renewal to return me to sign-in, so that I can start again cleanly.
19. As a student whose account was reset or deactivated, I want a clear message that I must sign in again, so that I am not shown a generic failure.

### Changing a required password

20. As a student whose account requires a password change, I want to change it in the desktop app, so that I do not need a browser on exam morning.
21. As a student, I want the change-password screen to appear only when my account requires it, so that it does not clutter ordinary use.
22. As a student, I want to be told when my new password and its confirmation differ before anything is sent, so that I can correct it immediately.
23. As a screen-reader user, I want the exam service's reasons for rejecting a password announced as a summary, so that I know what to fix.
24. As a student, I want to be returned to sign-in with a spoken confirmation after changing my password, so that I know the change worked and what to do next.
25. As a student, I want the temporary sign-in used to change my password never saved, so that it cannot be reused.

### Entry status

26. As a student marked absent, I want to hear that I have been recorded as absent, so that I understand why I cannot enter.
27. As a student marked absent, I want to be told to contact the invigilator, so that I know who can fix it.
28. As a student marked absent by mistake, I want the app to move me on automatically when the lecturer reverses it, so that I do not have to restart.
29. As a student, I want an entry state the app does not recognise treated as "not yet" with the exam service's announcement, so that a backend change never shows me a broken screen.
30. As a student, I want the app to keep checking my entry status on any blocked screen, so that I enter as soon as I am allowed.

### Start refusals

31. As a student, I want to be returned to the waiting screen when the lecturer has not opened the exam, so that I simply wait.
32. As a student who is not checked in, I want to be told to see the invigilator, so that I can be checked in.
33. As a student at a seat without a camera for an exam that requires one, I want to be told that specifically, so that the invigilator can move me.
34. As a student outside the entry window, I want to be told that entry has closed, so that I do not keep retrying.
35. As a student whose enrollment or account is not valid for the exam, I want to be told to see the invigilator, so that staff can resolve it.
36. As a student, I want to be told when the exam itself is misconfigured, so that I can report it as the exam's problem and not mine.
37. As a student, I want a refusal distinguished from an outage, so that I know whether waiting will help.
38. As a student, I want each refusal announced once in plain language, so that I am not flooded with repeated alerts.
39. As a student, I want an ambiguous start failure answered by looking up my existing attempt, so that a second attempt is never created.

### Answering

40. As a student, I want to answer multiple-response questions on the desktop, so that a paper containing them is not blocked.
41. As a keyboard user, I want to select and deselect each option of a multiple-response question, so that I can build my answer.
42. As a screen-reader user, I want to hear that a question allows several selections and how many I have chosen, so that I answer it correctly.
43. As a student, I want to clear a single-choice answer, so that I can leave a question unanswered after changing my mind.
44. As a student, I want multiple-response answers saved, retained, recovered and submitted exactly like single-choice answers, so that the same safety applies.
45. As a student, I want a paper containing an essay question to keep the current blocked explanation, so that I am not offered an answer form that cannot be saved.
46. As a student, I want the contents and review views to show a multiple-response question as answered once I select any option, so that my progress is accurate.

### Resilience to backend change

47. As a student, I want my attempt to load when the exam service adds information the app does not use, so that a backend release cannot break my exam.
48. As a student, I want the app to refuse an attempt whose status, question type or submission outcome it does not understand, so that my work is never misread.
49. As a developer, I want the contract gate to fail when the backend's responses drift, so that additions are noticed before an exam.
50. As a developer, I want requests built only from known fields, so that the exam service never rejects a save for an unexpected property.

### Preferences and gesture configuration

51. As a student, I want the player to start with the speech rate saved on my profile, so that spoken content is at my usual speed.
52. As a student, I want the player to start with my saved text size, zoom and contrast, so that I do not reconfigure at the exam desk.
53. As a student, I want my saved audio-feedback choice applied, so that the app sounds as I expect.
54. As a student, I want changes I make during an exam to stay on this computer, so that an exam never alters my profile.
55. As a student, I want the app to work with its built-in defaults when my preferences cannot be loaded, so that entry is never blocked by a settings failure.
56. As a student, I want to be told when defaults are in use because my preferences could not be loaded, so that I understand why the app looks different.
57. As a student, I want gesture input unavailable when my university has disabled it, so that the app matches the rules I was told.
58. As a student, I want gesture sensitivity, hold time and cooldown to follow my university's configuration, so that gestures behave as trained.
59. As a student, I want each supported gesture to trigger the action my university assigned, so that the mapping matches what I practised.
60. As a student, I want the device check to tell me when a configured gesture is not supported on the desktop, so that I am not surprised mid-exam.
61. As a university administrator, I want the desktop to honour the gesture configuration I published, so that the desktop and the configuration never contradict each other.

### Honest supervision messaging

62. As a student, I want the app to say that camera events are recorded on my computer only, so that I am not misled about who can see them.
63. As a student, I want gesture use not logged, so that my navigation is not recorded without purpose.
64. As a lecturer, I want no claim that I can see desktop supervision events, so that I do not rely on evidence that does not reach me.

### Removal of dead paths

65. As a developer, I want the legacy enrollment and exam-session calls removed from the production path, so that the desktop has one way into an attempt.
66. As a developer, I want the enrollment WebSocket client removed, so that the app does not try to open a connection that cannot exist.
67. As a developer, I want the development fixture's synthetic demo to keep working, so that the demo remains available without touching production paths.
68. As a developer, I want the code to say "attempt" where the glossary says attempt, so that the retired "exam session" term stops leaking into new work.

### Transport and configuration

69. As a developer, I want a packaged build to refuse any API root that is not HTTPS, so that passwords and sign-in credentials are never sent in clear text from an exam room.
70. As a developer, I want a development build to reach an HTTP test server I have explicitly named, so that I can test main-owned calls before TLS exists.
71. As a developer, I want that HTTP allowance compiled out of packaged builds, so that it cannot be switched on in production.
72. As a developer, I want a relative or missing API root reported at startup when the simulator is off, so that I do not chase an "unavailable" error.
73. As an exam-room operator, I want a clear statement that a packaged build needs TLS in front of the exam service, so that deployment is planned for it.

### Error handling

74. As a student, I want a conflict from the exam service treated differently from a server fault, so that the app recovers my attempt instead of telling me the service is down.
75. As a developer, I want the stable error code from every refusal available in both the exam window and main, so that behaviour is driven by codes and not by message text.
76. As a developer, I want only the stable code carried out of a refusal body in main, so that no other response content crosses that boundary.

## Implementation Decisions

### Source of truth

- The contract is the backend's newest branch, currently `origin/main`. The generated Swagger agrees with it on routes and fields but under-reports nullability, role restrictions and every error response; where they differ, the backend source wins.
- The backend is not changed. The only backend work is new provider tests that export recorded cases.

### Sign-in session (new deep module in main)

- Main owns the sign-in session. It holds the access token, the refresh token and the access-token expiry in the existing protected vault. The refresh token never crosses the bridge to the exam window.
- The module exposes a small interface: obtain a currently valid access token, report that a token was refused, sign in with a freshly issued pair, and sign out. Everything about timing, rotation and storage is hidden behind it.
- Renewal is serialized: concurrent callers share one in-flight renewal. This is required because the exam service revokes a refresh token the moment it is used.
- Renewal is proactive when roughly two minutes of validity remain, and reactive once after a refusal for expiry. A request refused for expiry is retried once with the renewed token.
- The renewed pair is written to the vault immediately on response. The residual crash window between the exam service rotating and the vault write is accepted; its consequence is a fresh sign-in.
- The exam window keeps reading the current access token over the existing bridge and asks main to renew on a refusal. It never renews by itself.
- Main's own callers (schedule review, admission, attempt polling, receipt confirmation) obtain their token from the same module.
- Sign-out calls the exam service's logout with the refresh token on a best-effort basis and clears the vault whether or not the call succeeds.
- A previously stored single access token (the current vault format) is treated as a session with no refresh token: usable until it expires, then a fresh sign-in.

### Renewal failure

- Two outcomes are distinguished. **Unreachable** is a network failure, a timeout or a server fault. **Refused** is a definitive rejection of the refresh token.
- During an attempt, unreachable follows the existing service-disconnected path: answers continue into the local journal, renewal keeps retrying, nothing is cleared.
- During an attempt, refused pauses answering and presents a re-sign-in prompt inside the lockdown session. The candidate identity of the new sign-in must equal the admitted candidate; any other account is rejected and the prompt stays. On success the same attempt is re-read and the journal replayed. The deadline is unaffected and remains visible.
- Outside an attempt, refused clears the session and returns to sign-in, as today.
- This adds a suspension reason for the lockdown state alongside the existing ones; it never releases restrictions by itself and never creates or submits anything.

### Change password

- A change-password screen appears only when sign-in or session restore reports that the account must change its password. There is no general entry point.
- It collects the current password, the new password and a confirmation. Mismatch between new and confirmation is checked locally.
- The exam service's rejection messages arrive as prose with no field mapping; they are shown as one announced error summary.
- The token used for the change is held in memory for that screen only and is never written to the vault. On success the desktop returns to sign-in with a spoken confirmation, because the exam service invalidates the old session.

### Entry status

- `Absent` is added to the entry-state contract and domain type. It permits neither review nor admission. In main it maps to the existing ineligible refusal.
- The exam window shows a blocked screen that speaks the exam service's announcement, tells the student to contact the invigilator, and keeps polling entry status so a reversed absence moves the student on.
- An entry state the desktop does not recognise is treated the same way: blocked and polling, with the exam service's announcement. The two permission flags from the exam service remain the gate for waiting and starting.

### Start refusals

- Main's backend client reads the first error entry from a refusal body, bounded in size and accepted only when it matches the stable-code pattern. Nothing else from the body is carried. This narrows ADR 0006's "nothing from the response body is carried" and that ADR is amended.
- A conflict response carrying a known start-refusal code is a typed refusal. Only a conflict with no recognised code is treated as a possible creation race and answered with a read-only lookup. Creation is still attempted at most once per admission (ADR 0007).
- Refusal codes are grouped into three student-facing outcomes:
  - **Wait**: the exam is not open. Return to the polling waiting screen.
  - **See the invigilator**: check-in required, camera seat required, entry window closed, exam unavailable for this enrollment. Each has its own spoken message.
  - **Exam problem**: paper unavailable, timing configuration conflict. The student is told the exam itself is misconfigured.
- The admission refusal type shared between main and the exam window gains these reasons in place of the single undifferentiated one.
- The exam window's HTTP error model gains a conflict kind so that conflicts stop sharing a kind with server faults. Existing recovery logic that keys on server faults is unchanged in behaviour.

### Answers

- The save and submission request contracts widen to two answer kinds: single-choice with zero or one selected option, and multiple-response with any distinct subset of the question's options. Essay remains unsupported in requests.
- The existing multiple-response question component from the synced pattern library is wired to the attempt adapter, the answer journal, recovery merging and submission.
- A question counts as answered when its selection is non-empty. An empty selection is a valid saved answer and is how a single-choice answer is cleared.
- The whole-paper check that blocks unsupported papers is narrowed to block only papers containing an essay question.
- Request bodies continue to be built from closed types with no extra properties, because the exam service rejects unknown request fields.

### Contract tolerance

- Response schemas stop rejecting unknown fields. All cross-field consistency checks remain (unique identities, receipt matches snapshot, revisions line up, deadline after start).
- These enums stay closed and an unknown value blocks: attempt status, question type, answer kind, final-answer outcome and submission reason.
- Entry state gets the fallback described above.
- This is recorded as a new ADR: the trade-off between never acting on what the desktop does not understand and not letting an additive backend change break a running exam.

### Student preferences and gesture configuration

- Student preferences are read once after sign-in and supply the starting values for the player's speech rate, text size, zoom, contrast and audio feedback. Changes during an exam stay local. The desktop never writes preferences.
- The gesture configuration is read at pre-flight. The desktop honours the enabled flag, confidence threshold, hold duration, cooldown, require-release and the bindings for gestures its recognizer already produces (open palm, closed fist, thumb up).
- A binding to a gesture the recognizer cannot produce is ignored for input and reported in the device check.
- If either read fails, the desktop uses its built-in defaults, says so, and never blocks entry.

### Supervision events

- The gesture and proctoring event calls are removed from the production path. Camera on and off are recorded in main's bounded local audit (ADR 0011). Gesture use is not logged.
- Student-facing monitoring text is reworded to say events are recorded on this computer and have not been received by the exam service.

### Removal of dead paths

- The enrollment status, device-check report and enrollment start calls, the unused exam-session start call, and the enrollment WebSocket client are deleted together with the controller branches, types and simulator handlers that exist only to serve them.
- The exam-session read, questions, answer and submit calls remain reachable only when the development fixture issuer is configured; they are unreachable in a production build.
- The signed-evidence calls are already unreachable for real exam schedules and are left as they are.
- The type that wraps an attempt under the retired "exam session" name is renamed to use "attempt", following the glossary.

### Transport and configuration

- Packaged builds require an absolute HTTPS API root with no override.
- Development builds may additionally use HTTP for hosts named in a separate explicit allowlist setting. The allowance is compiled out of packaged builds in the same way as the development trust keys.
- When the simulator is off, a relative or missing API root is reported at startup with a clear message.
- The session module records a second ADR: main owns the refresh credential, with rotation serialized in one place.

### Backend facts the implementation relies on

- Access token lifetime 15 minutes by default, zero clock tolerance; refresh token 7 days; both overridable by deployment. Each renewal revokes the token it used and issues a new pair.
- Every request re-validates the account's role, membership and security version, so a password reset or role change ends the session immediately.
- Refresh and logout are anonymous and take the refresh token in the body. Logout answers not-found for an unknown token.
- An unauthenticated or expired request is answered with an empty body. Other refusals use the standard envelope with the stable code first in the error list.
- The start route answers created (with a location) for a new attempt and success for an existing one.
- The student schedule list only ever contains published, open and closed exam schedules.
- Time-extension and camera-policy routes are not available to students; a later deadline is observed by re-reading the attempt.

## Testing Decisions

- **What a good test is here.** A test drives the desktop through its public behaviour (a route rendered for a student, or a main-process source called through its interface) and asserts what the student would perceive or what request left the app. It does not assert on internal state, private functions or call counts of internal collaborators. A recorded backend response is the input; an announcement, a screen, a stored session or an outgoing request is the output.
- **One seam: the HTTP wire as recorded from the real backend.** No new seam is introduced.
  - Backend provider tests export recorded request and response cases from the backend's test host. New exports cover: renewal success, renewal refusal, logout, change-password success and rejection, the absent entry state and its reversal, a multiple-response save and submission, clearing a single-choice answer, each start-refusal code, student preferences, and the gesture configuration.
  - In the exam window, those cases are replayed through the simulated network layer in route-level integration tests.
  - In main, the same cases are replayed through the injected fetch port that the schedule and admission sources already accept; the new session module takes the same port.
  - The contract gate remains the drift detector and gains negative probes for the new exports, including one that adds an unknown response field and must now pass, and one that changes a closed enum and must still fail.
- **Modules tested.**
  - The sign-in session module: proactive renewal, single retry after refusal, serialization of concurrent callers, immediate persistence, legacy single-token vault content, sign-out with the exam service unreachable.
  - Renewal failure in an attempt: unreachable keeps answering and retains work; refused pauses answering, accepts the same candidate, rejects another, and replays the journal.
  - Entry status: absent screen, announcement, continued polling, automatic progress after reversal, unknown-state fallback.
  - Admission source: each refusal code maps to its outcome; an uncoded conflict triggers a lookup and never a second creation.
  - Attempt answering: multiple-response selection, clearing single-choice, journal and recovery merge, submission with final-answer outcomes, essay paper still blocked.
  - Change-password route: appearance condition, local mismatch, announced rejection summary, return to sign-in.
  - Preferences and gesture configuration: applied starting values, no write-back, fallback and notice on failure, disabled gestures, unsupported binding reported in the device check.
  - Transport configuration: packaged build refuses HTTP; development allowlist; startup report for a bad API root.
- **Prior art.** The provider-backed auth, schedule, entry and attempt contract tests and their exported case files; the route-level integration tests for sign-in and schedules; the admission-source, attempt-polling, submission-receipt and connectivity tests in main that use a fake fetch port; the simulator's provider-parity test; the contract gate's negative probes; the accessible player tests that assert live announcements.
- **Accessibility assertions.** Every new or changed screen is tested for its announcement (role and text), keyboard operation and focus placement, following the existing player and exam-day tests. Automated checks do not establish NVDA or physical-device acceptance; that remains a manual step.
- **Removal is tested by absence.** The boundary check and a production-build assertion confirm that the deleted routes and the WebSocket client are not reachable outside the development fixture.

## Out of Scope

- Any change to backend production code.
- Essay questions: text entry inside lockdown, spoken word count, saving long text, dictation.
- Personal keyboard shortcuts and any key remapping inside lockdown.
- Finger-count and thumb-down gesture recognition.
- Writing student preferences from the desktop.
- Student results and notifications.
- Staff exit authorization, signed admission evidence, signed session status and audit ingestion for real exam schedules (ADRs 0006, 0009, 0011 stand).
- Providing TLS for the exam service. It is a deployment dependency of any packaged build.
- A packaged end-to-end test seam against a live backend.
- NVDA, physical-device and Windows native-control acceptance.

## Further Notes

- **Deployment dependency.** A packaged build cannot be used in an exam room until TLS is placed in front of the exam service. If a packaged demo is needed before that, the HTTPS decision must be revisited explicitly; it must not be relaxed silently.
- **Unverified value.** The test server's actual access-token lifetime was not observed. The expiry returned at sign-in is authoritative and the session module must use it, never a hardcoded duration.
- **Branch drift.** The backend's `dev` branch does not contain the absent entry state or personal shortcuts. Provider tests for this spec must run against the newest branch.
- **ADRs to write with the work.** (1) Main owns the refresh credential and serializes rotation; includes the stay-in-attempt rule for renewal failure. (2) Contract tolerance: ignore unknown response fields, keep safety enums closed. (3) Amend ADR 0006 to allow the stable refusal code to be read from a response body.
- **Glossary.** The root glossary was reshaped during the audit: "Exam session" and "Session flag" are retired; Exam schedule, Entry status, Absent, Start refusal, Multiple-response question and Student preferences are added; Enrollment is narrowed to a student's registration on an exam schedule. New work uses these terms.
- **Suggested slicing.** The work separates cleanly into: dead-path removal; transport configuration; the session module with renewal; renewal failure in an attempt; change password; absent and unknown entry states; typed start refusals; multiple-response answering; contract tolerance; preferences; gesture configuration; supervision messaging. Session renewal is the only one that blocks a real exam longer than the token lifetime and should go first after the removals.
