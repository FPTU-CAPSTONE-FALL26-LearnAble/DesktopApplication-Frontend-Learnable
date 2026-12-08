# Manual acceptance

Automated tests run in jsdom and Node, with the OS, the backend and the screen reader faked. This page lists what they cannot prove and what still needs a person, a real Windows machine or a real backend.

For each run, record:
- the app commit and the backend version;
- the Windows build, and the NVDA version and voice;
- the devices used and the network conditions;
- what was heard or seen, and pass or fail.

Use a disposable test account and attempt. Never reset a real student's work.

Earlier records (Windows demo acceptance on 2026-11-12, the rollout check on 2026-11-13, the recovery check on 2026-11-04, and the player and spoken-content checks in early November) are in git history under `docs/*_ACCEPTANCE.md` (commit `2fc6cf7`).

## Blockers before any real exam

| Blocker | State |
|---|---|
| Lockdown mode | One mode in every build ([ADR 0015](adr/0015-one-lockdown-mode-for-every-build.md)). Forbidden and approved application lists are still empty. A full-length lease expiry has not been observed. |
| HTTPS backend | Packaged builds require an `https:` API root. No deployed HTTPS environment with disposable data and test accounts in every password state has been identified. |
| Code signing | The installer, watchdog and companion are unsigned. SmartScreen and antivirus behavior are not examined. |
| Backend telemetry | Activity, heartbeat and recording uploads are not wired ([backend-integration.md](backend-integration.md#not-wired-yet)). |
| Institutional approvals | Audit retention, the recovery lease length and deployment at assigned seats on student-owned devices. |

## On a packaged Windows client

| Check | What to verify | Evidence so far |
|---|---|---|
| Full exam day | Sign in, confirm, check-in, devices, notices, automatic entry, answer, submit, release, against a real backend | Automated; no manual run against a real backend has been recorded |
| Recovery | Emergency shortcut and button, lease expiry, watchdog release when main hangs, with Task Manager and Windows security still usable | `npm run test:recovery` measured, and passed by hand on 2026-11-04 in a dev session |
| Keyboard & gesture controls | Alt+Tab, the Win key, Task View, Win+D/S/A/N, Ctrl+Win+Left/Right, Alt+F4, touchpad multi-finger shortcuts and fullscreen touch edge swipes are restricted while restricted and restored after release (without modifying OS settings; some Windows 11 DWM gestures may still pass through) | Companion hook tests on real processes; never tried interactively when packaged |
| Capture and clipboard | Snipping Tool and screenshots are excluded; the clipboard is cleared on entry; copy and paste follow the policy | Automated only |
| Forbidden apps and VMs | A listed app suspends answering, and closing it resumes; real VM guests on several hypervisors | Real companion tests on one host; VMs not tried |
| Packaged assets | MediaPipe models load offline from the package; the absolute API root is used | Unpacked build only |

## Screen reader and accessibility (NVDA and Narrator)

None of this has been heard on real NVDA yet; jsdom checks only that the right calls are made. Repeat each check with Read aloud off and on.

- **Sign-in.** An invalid password speaks the error summary once.
- **Exam-day screens.** Each screen's context is spoken once. Camera success plus "gestures unavailable" make one notice, not two.
- **Player.**
  - Question 1 is spoken once as "Question 1 of 10. …".
  - Options speak their own name and state once per keypress, with no second reading by the app.
  - Contents, filters, Review and the submit dialog keep focus meaningful.
- **Clear answer.** Reset answer says "Selection cleared". The question shows as Unattempted, and the backend holds an empty answer after reconnecting.
- **Quiet by default.** Countdown ticks and successful saves are silent. Each time warning is spoken once. A save or connection failure is spoken once, and so is its recovery.
- **Lockdown speech.** Suspension, recovery and release messages are spoken once and say what the student should do.
- **Vietnamese content.** A genuine Vietnamese question is read in a Vietnamese voice when NVDA is set to switch, and is never repeated in English.
- **Low vision.**
  - Check 100%, 150% and 200% text, Light and Dark, and Windows contrast themes.
  - Focus stays visible, nothing is clipped, and every control can be reached with 60+ questions.

## Answers and submission against a real backend

| Check | Expected |
|---|---|
| Offline editing | Edit offline, reload, reconnect: the exact last answer reaches the backend, and "Saved" never shows before acknowledgement |
| Expiry | The deadline passes during an overlay: overlays close and editing stays locked; unsaved edits stay pending until recovery |
| Lost submit response | Drop the response after the backend has finalized, then reload: the original receipt comes back and nothing is submitted twice |
| Unknown status | Submission status can't be read: the exam stays locked and offers to check again |
| Camera and gestures | With a real camera, gestures work alongside the keyboard and the camera stops on submit or exit. Repeat with no camera and with a failed model load. |
