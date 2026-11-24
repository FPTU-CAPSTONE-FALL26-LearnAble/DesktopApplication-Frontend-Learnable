# Windows restricted exam client design

Status: accepted, 2026-11-04. The user confirmed the consolidated plan captures our shared understanding. Interview decisions Q1–Q19 are accepted and recorded in ADRs 0001–0005. The contracts below define the planned implementation; they are not existing APIs or implemented security guarantees. No functional decision remains open in this interview. Backend integration and real Windows acceptance are implementation dependencies.

## Goal and boundary

Build a custom Windows 11 restricted exam client inside LearnAble Desktop for student-owned devices. Deter and record ordinary escape attempts. Local administrators, compromised OS components, external cameras, and sophisticated VM evasion are outside the initial security promise. Other operating systems and institution-managed lockdown require separate designs.

Demo mode deliberately permits escape. Every demo lockdown expires after five minutes even if the exam deadline is later. This is a restriction deadline, not an exam deadline. Demo expiry preserves the attempt, disables further editing until recovery/admission is reconciled, and records an interruption. It never claims a submitted attempt.

## Responsibility by layer

| Layer | Owns | Boundary |
|---|---|---|
| UI engine: existing React exam player | Questions, answers, autosave, accessibility, pre-flight presentation, countdown, suspended-state and recovery UI | Treat all messages as untrusted requests or observations; no Node, Electron, arbitrary files, commands, or OS APIs |
| Secure intermediary: sandboxed CommonJS preload | Named typed operations, schema validation, filtered event subscriptions with unsubscribe | Keep context isolation and sandbox enabled; expose neither raw ipcRenderer nor a generic channel dispatcher; never expose IPC event objects |
| Privileged main process | Authoritative restriction state, policy verification, IPC authorization, admission/release checks, window/navigation/network rules, clipboard and display monitoring, audit persistence | Main is privileged relative to web content, not automatically a Windows administrator; validate exact main frame/window, canonical document identity, payload, session, state and authorization on each call |
| Native Windows companion | Ordinary keyboard-hook controls, process observations and VM signals unavailable through supported Electron APIs | Standard-user process initially; authenticated narrow local protocol, fixed executable path, no arbitrary commands or paths; never accept web-originated process IDs for termination; no administrator service in this version |
| Independent recovery watchdog | Fixed demo deadline, healthy-main heartbeat lease, cleanup/release or termination of this client's own stuck processes | Start and verify before applying restrictions; renderer/main cannot extend the five-minute demo cap; killing one watchdog is still possible for a local administrator |
| Exam service / staff tools | Policy authority, admission, deadline, saved answers, submission acknowledgement, staff authorization and received audit events | New signed policy/authorization/receipt contracts need backend implementation; existing provisional endpoints do not establish these guarantees |

Keep process-neutral contracts in src/shared/contracts and domain types in src/shared/domain. Implement main controls under src/main, the bridge under src/preload, and UI integration through feature public APIs and app composition. Preserve the sandboxed out/preload/index.cjs entry. Do not edit synchronized src/renderer/shared UI locally.

## Lifecycle and invariants

Track restriction state independently from exam attempt/submission state:

1. IDLE: sign-in and ordinary app use; demo recovery options are visible before activation.
2. PREFLIGHT: obtain staff policy, check readiness, test required controls and watchdog, verify exit availability. Recheck volatile conditions immediately before activation.
3. ARMING: create a lockdown identity, audit start intent, establish watchdog deadline, apply reversible controls. Roll back in reverse order if any required step fails. Acquire single-instance protection before this flow.
4. ADMITTING: restrictions are active before the admission request. Reconcile ambiguous admission responses against the existing session, rather than creating another attempt. On failed admission release restrictions; preserve any already-created attempt for reconciliation.
5. ACTIVE: permit answering only after authoritative admission, matching policy/session, current readiness, and unexpired exam deadline.
6. SUSPENDED: stop answer editing while preserving answers and retrying synchronization. Readiness failures require staff-authorized resume after readiness is restored. Connectivity-only suspension resumes automatically after verified service recovery, valid readiness and active-session/deadline reconciliation. Maintain a set of suspension reasons: connectivity recovery cannot clear a concurrent security suspension.
7. RELEASING: stop new editing, record release intent, remove hooks and registrations, close resource views, release fullscreen/topmost, finish bounded audit flush and release local resources. A log/network failure must not trap a demo user.
8. RELEASED: require explicit recovery and a new authorized lockdown/admission reconciliation before editing again. An existing attempt remains the same attempt.

Normal release follows verified server submission acknowledgement. Exam expiry ends editing and triggers the existing durable submission workflow; expiry alone does not authorize a successful-submission claim. Demo emergency release, staff-authorized release, watchdog expiry and crash recovery are independent release reasons.

Connectivity is service reachability, not merely navigator.onLine. After 30 seconds of lost exam-service connectivity, suspend. During the grace period retain work and retry; the deadline continues. Any validation or saving failure is visible and never silently treated as success. Reconnect reconciles server deadline, admission and submission before re-enabling editing.

Replace the current packaged-startup kiosk behavior: sign-in, policy presentation and pre-flight run outside lockdown; only ARMING enables restrictions. Present the five-minute cap, clipboard clearing, emergency controls and unsaved-edit risk before activation. Renderer route changes or repeated entry requests cannot reset the watchdog lease.

Missing/failed/unknown required capabilities block entry. A failed required control after admission creates a security suspension. Optional capabilities show explicit warnings and coverage status. A demo policy may mark unavailable controls optional; it cannot claim that a warning is a successful check. Confirmed forbidden conditions, such as a detected VM or second monitor, remain entry blockers under the agreed policy.

## Functional controls and honest guarantees

| Requirement | Owner and handling | Limit / fallback |
|---|---|---|
| Staff setup | Central staff policy defines approved resources, capabilities and exit authorization; student UI only runs pre-flight | No student-editable authoritative policy or universal master password |
| Fullscreen and window controls | Main creates frameless fixed-size kiosk exam window, removes menus, blocks normal close/minimize/resize while restrictions apply, monitors unexpected fullscreen/focus changes | This is application-window control, not an OS security boundary; emergency release bypasses ordinary close blocking |
| Taskbar / docks | Use fullscreen/kiosk coverage; release it on cleanup | Demo never kills Explorer or permanently changes shell/taskbar policies; other OS docks deferred |
| App switching and shortcuts | Main filters app-delivered input; native companion suppresses tested ordinary shortcuts while respecting approved accessibility commands | globalShortcut registers accelerators and can fail; it is not a comprehensive filter. Ctrl+Alt+Del and Task Manager remain recovery routes; hook health must be monitored |
| Notifications / overlays | Suppress app-generated notifications, deny web notification permissions, ask user to enable Windows Do Not Disturb during pre-flight | Arbitrary system overlays and secure desktop dialogs cannot be guaranteed suppressed in this profile; no persistent notification policy mutations |
| Single instance | Main uses Electron single-instance lock before window/session initialization; second-instance launches cannot replace policy or navigate an active exam | Does not stop tampered copies controlled by a local administrator |
| VM refusal | Companion gathers documented VM indicators; main classifies detected / not detected / unknown and enforces readiness policy | Detection can be evaded or falsely match legitimate virtualization; unknown blocks when verification is required, or produces a visible warning only when explicitly optional in demo policy |
| One display | Main checks Electron display enumeration at entry and subscribes to added/removed/metrics changes; companion may be needed to identify mirrored physical outputs not adequately represented by logical displays | Any forbidden added display suspends the attempt; app does not physically disable outputs. Test docks, mirroring, wireless and virtual displays; unknown topology is not proof of one physical monitor |
| Clipboard | Main clears the current clipboard at ARMING after advance explanation; block app copy/cut/paste routes and browser clipboard permissions under policy, with approved accessibility accommodations | No continuous global clipboard policing or changes to Windows clipboard-history settings; clearing loses existing current contents and does not reliably purge history/cloud sync |
| Capture protection | Main applies supported content-protection API, blocks app print/capture routes, detects forbidden capture processes when observable | Excludes supported OS capture paths, not all capture tools or cameras. Never claim every screenshot was blocked or every attempt observed |
| DevTools / context menus / source | Production disables DevTools, remote debugging, arbitrary source-view schemes, and context-menu actions; allow only explicitly needed accessible app actions | This does not make delivered JavaScript or exam data secret from a device administrator |
| Processes | Companion reports policy-matching process observations, main blocks entry/suspends and asks user to close them | No automatic termination of unrelated apps; preserve NVDA, OS/security processes and approved assistive tools; process name alone is weak identity |
| Navigation / popups | Main denies by default and parses canonical URLs; exact scheme/host/port and approved paths, no naive prefix matches. Validate redirects, frames, resource views, schemes, downloads, print and permission requests | Disable current shell.openExternal behavior while restricted; initial profile denies popups. Address-bar-less windows do not establish isolation |
| Network resources | Separate per-session permissions for documents/resources/API/media/authentication/WebSocket traffic, enforced in main's Chromium session and any main-owned requests | Include required fonts, media and gesture-model files deliberately. Policy is locked for the session; no arbitrary renderer proxy requests. This is not a device-wide firewall |
| Audit | Main writes bounded durable events and uploads with acknowledgements/retries and sequence deduplication; companion events carry origin and are distinguished from UI observations | Local administrator can tamper; renderer may omit/fabricate observations. Do not claim complete shortcut or capture-attempt coverage |

Approved content/resource views get a dedicated restricted session, no privileged preload bridge, no inherited opener privileges, no generic downloads, and independently applied navigation/permission rules. Keep arbitrary remote content out of the privileged local application document.

## Typed bridge and IPC contracts

These names and shapes define planned contracts, not existing APIs. One explicit bridge method per request. Use runtime schemas and bounded sizes; no generic execute, navigate, kill-process, read-file, emit-event or unlock channels.

Common request context: { requestId, lockdownId? }. Main derives candidate/exam identity from authenticated policy/session, rather than trusting identity fields supplied by UI. A reply is { requestId, ok: true, value } or { requestId, ok: false, error: { code, retryable } }. Error details are sanitized; authorization tokens never enter logs.

| Bridge method / IPC channel | Request | Response / authority |
|---|---|---|
| getState / lockdown:get-state | Empty | Redacted RestrictionSnapshot, including active state, mode, sequence, demo deadline, readiness/capability status and recovery availability |
| runPreflight / lockdown:preflight | { examId } | main resolves trusted policy and returns policy version plus checks with pass/fail/unknown; no arbitrary URLs or process lists accepted |
| requestEntry / lockdown:request-entry | { examId, preflightId } | main rechecks policy/controls, arms restrictions and authorizes admission flow; return correlated entry status, not a reusable unlock token |
| presentAdmission / lockdown:present-admission | { lockdownId, admissionEvidence } | Bounded signed service evidence; main checks exam, candidate, attempt, policy, expiry and current restriction state before ACTIVE |
| presentSessionStatus / lockdown:present-session-status | { lockdownId, statusEvidence } | Verifies fresh challenge-bound service status for connectivity recovery and deadline reconciliation; cannot clear security suspension reasons |
| requestResume / lockdown:request-resume | { lockdownId, authorization? } | main rechecks readiness; verifies staff authorization when required; connectivity-only recovery reconciles trusted service evidence |
| presentSubmission / lockdown:present-submission | { lockdownId, receiptEvidence } | main verifies service acknowledgement tied to the admitted attempt before normal release; replaces trust in bare examSubmitted |
| requestStaffExit / lockdown:request-staff-exit | { lockdownId, authorization } | validates scoped purpose, expiry, nonce and current session before release; authorization never logged |
| requestEmergencyExit / lockdown:request-emergency-exit | { lockdownId } | Accepted only in explicit demo mode; begins recovery without password, internet, renderer save completion or backend acknowledgement |
| reportObservation / lockdown:report-observation | { lockdownId, kind, boundedMetadata } | allowlisted renderer-only observations; main stamps and labels source=renderer; cannot alter policy or directly authorize transitions |
| onState / lockdown:state | main → local UI | Versioned state snapshot with strictly increasing sequence; unsubscribe supported |
| onEvent / lockdown:event | main → local UI | Redacted observation/recovery event for accessible announcements; not the complete private audit store |

Admission/submission evidence is necessary because a compromised renderer can forge a Boolean exam-started/submitted message or a receipt-shaped object. Main verifies service-signed evidence using pinned trust material, with renderer acting only as transport. Main-owned online verification was considered; signed documents preserve current HTTP ownership without trusting renderer assertions. The renderer may withhold evidence and cause safe suspension but cannot create valid authorization.

For policy fetch/entry, main supplies a one-use challenge in the pre-flight result. Entry remains non-active until matching signed evidence returns. For reconnect, main emits a fresh service-status challenge through the state subscription; a cached response cannot establish new service reachability. Invalid, expired, wrong-session or replayed evidence returns a typed failure and never resumes editing.

IPC checks: exact current webContents and main frame, canonical packaged document (or separately gated exact development origin), active session binding, runtime payload validation, state transition authorization, replay resistance and per-method rate limits. Iframes and resource views cannot call privileged methods. Idempotent retry handling returns the prior result for the same request and rejects reused IDs with different payloads. Listener teardown prevents duplicate notifications and leaked capabilities.

## Policy and evidence contracts

PolicyEnvelope: { schemaVersion, policyId, policyVersion, examId, candidateScope, issuedAt, expiresAt, profile, navigationRules, resourceRules, requiredCapabilities, forbiddenApps, approvedAssistiveTools, clipboardRules, exitRules, signature, keyId }.

AdmissionEvidence: { schemaVersion, admissionId, examId, candidateId, examSessionId, attemptId, lockdownId, deviceSessionChallenge, policyId, policyVersion, serverTimeUtc, deadlineUtc, issuedAt, expiresAt, signature, keyId }.

SessionStatusEvidence: { schemaVersion, examSessionId, attemptId, lockdownId, policyVersion, challenge, status: active | expired | submitted | revoked, serverTimeUtc, deadlineUtc, issuedAt, expiresAt, signature, keyId }.

StaffAuthorization: { schemaVersion, authorizationId, purpose: exit | resume, lockdownId, attemptId, deviceSessionChallenge, policyVersion, issuedAt, expiresAt, nonce, signature, keyId }. Offline authorization is verified without a network call and is purpose-bound, short-lived and single-use. Main exports a bounded recovery challenge through trusted local UI; staff obtain an authorization from a separate staff device/tool and transfer it to the client. Staff signing keys never reside on student devices. It is not an institution-wide password.

Bind offline time to the last verified server time plus monotonic elapsed time within the current process/session. After restart, clock uncertainty or loss of the anchor, require fresh signed time/status before accepting time-limited staff authorization. Demo emergency escape still works immediately. Consume authorization IDs/nonces atomically in a local ledger and reject cross-session/device challenge mismatches; retain consumed IDs for the active session. Local administrator rollback/tampering remains outside the trust guarantee.

SubmissionEvidence: { schemaVersion, receiptId, examId, candidateId, attemptId, policyVersion, submittedAt, signature, keyId }. Exact bindings must match the authoritative backend receipt model; never invent a client-side submission acknowledgement.

All signed envelopes use a versioned deterministic encoding and a maintained signature implementation; verification selects only locally approved algorithms and pinned keys, not arbitrary caller-supplied algorithms, key URLs or trust roots. Apply key validity/rotation policy, strict field bounds and purpose separation. The backend must authenticate the candidate/staff principal and enforce admission, deadline and submission rules independently of client assertions. Signatures authenticate service statements, not the integrity of a student-owned device or renderer-observed events.

Demo fixtures use separate development keys and explicit mock trust configuration, excluded from production trust stores. Existing Electron version is a baseline, not an endorsement for deployment; verify APIs against the pinned version and plan an upgrade to a supported security-maintained Electron version before release.

## Audit event contract

AuditEvent: { schemaVersion, eventId, lockdownId, examSessionId?, attemptId?, policyId, policyVersion, sequence, occurredAtUtc, monotonicElapsedMs, source: main | native | renderer | watchdog, type, severity, metadata, serverReceivedAtUtc? }.

Event types: preflight.completed, lockdown.arming, lockdown.started, admission.failed, connectivity.lost, connectivity.restored, shortcut.blocked, shortcut.observed, display.changed, process.forbidden-detected, vm.detected, control.failed, window.focus-lost, window.focus-restored, navigation.blocked, attempt.suspended, attempt.resumed, submission.acknowledged, staff.exit-authorized, emergency.exit-requested, watchdog.timeout, demo.limit-reached, lockdown.release-started, lockdown.released, recovery.detected, audit.upload-failed, audit.gap, clock.changed.

Only emit blocked when the control actually confirms suppression; an unobservable OS shortcut cannot be logged as a known attempt. No raw keystrokes, clipboard contents, credentials or answer text. URLs are redacted to policy identifiers or necessary origin/path data without query strings, fragments or embedded credentials. Process events contain only minimum policy-match identity, not a full student application inventory uploaded to the server.

UTC is wall time and can jump. Monotonic time plus sequence establishes local ordering; record detected wall-clock changes and server receipt time rather than claiming exact globally trustworthy occurrence time. Offline events preserve local times and receive server times on upload. Local durable storage is not tamper-proof; cryptographic chains alone do not solve local-administrator trust.

Demo retention is seven days and at most 10 MB (10,000,000 bytes) total local audit storage, including unuploaded events and indexes. Rotate bounded files, evict expired data first and then oldest data when needed, and reserve bounded space within the cap for gap summaries containing missing sequence ranges, counts and reasons. Deletion before upload is permitted by this explicit demo retention policy and must be disclosed as missing evidence. If writes fail completely, show a visible degraded-logging warning and report the known gap on restart/upload when possible; never claim that every gap was durably recorded. Production retention requires an institutional policy. Retention is independent of answer persistence and never deletes attempt work.

## Recovery and cleanup

Before applying any controls, start the watchdog and verify the five-minute absolute lease and ten-second heartbeat timeout. Watchdog health includes a responsive renderer check; main must not keep reporting healthy while the exam UI is hung. Main-originated authorization/recovery state is never dependent on renderer messages alone. Renderer responsiveness checks are best effort; the independent fixed deadline and human OS fallback still apply. Timeout values are scheduling targets rather than hard real-time guarantees during an OS stall.

The watchdog/companion protocol is local and inaccessible through the web bridge: ARM { lockdownId, ownedProcessHandles, fixedDeadline, heartbeatTimeout }, HEARTBEAT { lockdownId, sequence, rendererHealthy }, RELEASE { lockdownId, reason }, and STATUS/OBSERVATION messages with bounded allowlisted kinds. Use authenticated inherited pipes or equivalently restricted local IPC, per-launch secrets, identity checks and bounded frames. ARM is one-shot for a lease; heartbeats cannot extend its absolute deadline. Retain verified process handles rather than terminating by name or a potentially reused PID. Main loses its lease if it stops communicating; companion hook ownership must also be tied to the lease so main termination cannot strand hooks. If watchdog failure is observed by healthy main, main initiates release immediately; simultaneous failures retain Task Manager/security-screen recovery and process-owned hook teardown.

Every acquired resource has an idempotent inverse: unregister this app's shortcuts, release this app's hook, release kiosk/topmost state, close this app's restricted views, and stop only this app's owned companions. No shell termination, persistent OS settings or unrelated process termination. OS-tied resources must disappear when their owning process dies.

On healthy emergency release main performs bounded cleanup. If main is stuck, watchdog terminates only verified owned client processes and releases its own controls. Record intent before termination where possible and record recovery on restart; a hard crash cannot guarantee a final log event. Windows security/Task Manager remains the independent human fallback if both app and watchdog fail. Power loss and forced termination are recoverable interruptions, not completed submissions.

Do not wait indefinitely for saves, audit uploads, clipboard operations or backend responses before demo escape. Preserve already-durable work; unsaved in-memory edits can be lost on force termination. A watchdog cannot guarantee preserving data held only in a hung renderer. Reconcile pending saves, deadline, admission and submission on restart before enabling editing.

## Implementation sequence and acceptance

1. Recovery harness first: explicit demo flag, visible escape, successfully registered escape shortcut, independent watchdog and fixed cap, with no real restrictions. Test hung main, hung renderer, process termination, offline escape, and watchdog failure with OS fallback.
2. Main-owned restriction state and IPC: schemas, sender/frame/session checks, idempotency, authoritative admission/submission proof, transition rejection and trusted policy loading. Backend/mock contracts remain explicit dependencies.
3. Reversible Electron controls: window configuration, display observation, permissions, navigation/redirect/frame/popup/download guards, capture protection and agreed clipboard behavior. Remove external-browser escape during restrictions.
4. Native capability adapter: tested ordinary hotkey filtering, forbidden-app observations, VM and physical-display readiness; report unsupported/unknown honestly. Preserve NVDA and keyboard navigation.
5. Integrate admission, autosave, suspension, unchanged deadline semantics, 30-second network grace, staff resume/exit, submission recovery and audit upload/replay.
6. Run typecheck, existing tests, source-boundary checks, UI-sync integrity and build. Add meaningful state/IPC/policy/recovery tests; test real Windows behavior separately rather than relying on jsdom.

Windows acceptance includes Alt+Tab/Win/Task View and registration conflict behavior; Alt+F4; secure desktop and Task Manager escape; supported capture paths; dock/hotplug/mirroring; forbidden process start; real and uncertain VM signals; NVDA navigation/readout; policy tampering; unauthorized iframe IPC; redirects and denied schemes; exact 30-second suspension; deadline expiry offline; staff authorization replay; disk/log failure; crash/restart; repeated cleanup and watchdog lease expiry. Use owned disposable test sessions, never enable untested lockdown on a real exam candidate.

## Decision closure and implementation dependencies

Q1–Q19 are settled, and the user has confirmed shared understanding of this concrete consolidated plan. The design interview is complete. Implementation has not started.

Dependencies to complete during implementation: backend/staff-tool signed contracts and key distribution; a native companion and independently packaged watchdog; required/optional capability configuration for the actual Windows build; authoritative admission/deadline/submission reconciliation; real NVDA and Windows acceptance; and an institution-approved production retention/deployment policy before any production rollout. Native language/library and concrete encoding choices remain routine implementation decisions within these constraints, not changes to the agreed security promise.

The first milestone is the safe recovery harness. Do not apply real restrictions until the independent recovery tests pass. The demo cannot be represented as a production SEB-equivalent environment.

## Primary references

- Electron security: https://www.electronjs.org/docs/latest/tutorial/security
- Electron sandbox: https://www.electronjs.org/docs/latest/tutorial/sandbox
- Electron displays: https://www.electronjs.org/docs/latest/api/screen
- Electron accelerator registration: https://www.electronjs.org/docs/latest/api/global-shortcut
- Electron BrowserWindow/content protection: https://www.electronjs.org/docs/latest/api/browser-window
- Windows capture affinity limitations: https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setwindowdisplayaffinity
- Windows hook health: https://learn.microsoft.com/en-us/windows/win32/winmsg/lowlevelkeyboardproc
- Windows Keyboard Filter editions: https://learn.microsoft.com/en-us/windows/configuration/keyboard-filter/
- NVDA supported interactions: https://api.nvaccess.org/documentation/userGuide.html

References describe current documentation; validate concrete API availability and behavior against the selected Electron/Windows build before implementation.
