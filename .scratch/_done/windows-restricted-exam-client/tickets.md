# Windows restricted exam client tickets

Source spec is [Windows restricted exam client](spec.md). Tickets 01–15 are the demo workstream approved on 2026-11-04. Tickets 16–24 cover the backend integration approved on 2026-11-09.

## Demo workstream

| Ticket | Blocked by | Deliverable |
|---|---|---|
| [01: Safe demo recovery harness](issues/01-safe-demo-recovery-harness.md) | None | A presenter can start a clearly labeled restriction-free demo session, inspect its recovery status, leave immediately, and recover when the application freezes. This is the safety foundation; do not enable real kiosk restrictions or native input hooks in this ticket. |
| [02: Signed exam policy and pre-flight results](issues/02-signed-policy-and-preflight.md) | 01 | A student retrieves staff-authorized exam policy and receives accessible, honest readiness results before restrictions begin. Deliver the policy service contract, desktop flow and isolated development fixture together; unsupported checks never masquerade as successful checks. |
| [03: Protected admission and fullscreen session](issues/03-protected-admission-and-fullscreen.md) | 02 | A student enters a fullscreen restricted session immediately before verified exam admission, with safe rollback if entry fails and no duplicate attempt after ambiguous service responses. |
| [04: Verified submission and interrupted-attempt recovery](issues/04-verified-submission-and-recovery.md) | 03 | A student can submit normally or recover an interrupted attempt without losing durable work, duplicating submission or treating an exit as successful completion. |
| [05: Staff-authorized exit and security resumption](issues/05-staff-exit-and-security-resume.md) | 03 | A student sees why answering is suspended, and authorized staff can resume a ready session or release restrictions using session-specific credentials, including offline recovery when trusted time is available. |
| [06: Restricted navigation and approved resources](issues/06-restricted-navigation-and-resources.md) | 03 | A student can use approved exam resources while unauthorized navigation, external browsers and popups cannot provide an ordinary escape from the restricted session. |
| [07: Single-monitor readiness and display-change suspension](issues/07-single-monitor-and-display-suspension.md) | 05 | A student is checked for the permitted monitor setup before entry and sees a preserved, suspended attempt if a forbidden display appears during the sitting. |
| [08: Clipboard, capture and browser-surface restrictions](issues/08-clipboard-capture-and-browser-surfaces.md) | 03 | A student takes the exam with the agreed clipboard and browser-surface restrictions and supported capture protection, while approved accessibility accommodations and safe exit remain available. |
| [09: Forbidden-application readiness and monitoring](issues/09-forbidden-application-monitoring.md) | 05 | A student sees which forbidden application must be closed before entry, or why an active attempt has been suspended, without the client terminating unrelated software. |
| [10: VM readiness checks](issues/10-vm-readiness-checks.md) | 09 | A student receives an honest VM-readiness result and cannot enter when virtualization is detected or required verification cannot be completed. |
| [11: Ordinary app-switching restrictions with accessibility](issues/11-accessible-app-switching-restrictions.md) | 09 | Ordinary app switching is restricted during the exam using tested native controls, while approved NVDA commands, keyboard navigation and demo recovery still work. |
| [12: Service-disconnection suspension and reconnection](issues/12-connectivity-suspension-and-reconnection.md) | 04, 05 | A student can survive a brief service interruption, is paused after 30 seconds without service, and resumes safely on verified reconnection without losing work or bypassing another suspension. |
| [13: Private, bounded local audit history](issues/13-private-bounded-local-audit.md) | 03 | Students and staff can see honest security logging status while the client durably records a privacy-conscious, bounded history of the lifecycle observations already emitted by each slice. |
| [14: Reliable audit upload and acknowledgement](issues/14-audit-upload-and-acknowledgement.md) | 13 | Locally recorded supervision evidence reaches the service after interruptions without duplicate received events, while staff can distinguish acknowledged records from evidence gaps. |
| [15: Integrated packaged Windows acceptance](issues/15-packaged-windows-acceptance.md) | 06, 07, 08, 10, 11, 12, 14 | A presenter can demonstrate the complete packaged Windows restricted-exam flow and its recovery paths with recorded evidence of what actually works, including accessibility and explicit service/OS limitations. |

Tickets 01–03 provide the existing demo baseline. Continue the demo workstream using its listed blocking edges.

Recovery is proven before real restrictions. Development signing fixtures never stand in for completed production backend/staff integration. Ticket 15 records actual packaged Windows/NVDA/service results and any remaining external dependencies honestly.

## Backend integration workstream

| Ticket | Blocked by | Deliverable |
|---|---|---|
| [16: Handle required password change before pre-flight](issues/16-forced-password-change-before-preflight.md) | None | A student whose account requires a password change can complete it outside lockdown and sign in again before selecting an exam. |
| [17: Review pre-flight by schedule with a main-owned local policy](issues/17-signed-preflight-by-schedule.md) | [02](issues/02-signed-policy-and-preflight.md) | A student can select a real schedule and review exam rules and device readiness; main builds the policy and confirms eligibility from entry status |
| [18: Admit the student to the correct attempt through main](issues/18-protected-admission-and-attempt-binding.md) | [03](issues/03-protected-admission-and-fullscreen.md), [17](issues/17-signed-preflight-by-schedule.md) | An eligible student enters a restricted session and receives the exact attempt the existing backend started or returned |
| [19: Release after a main-verified submission receipt](issues/19-backend-signed-submission-receipt.md) | [04](issues/04-verified-submission-and-recovery.md), [18](issues/18-protected-admission-and-attempt-binding.md) | A student can submit or recover the outcome and leave lockdown after main confirms the receipt it fetched itself |
| [20: Reconcile connectivity and extended deadlines through main](issues/20-signed-status-and-authorized-deadline.md) | [12](issues/12-connectivity-suspension-and-reconnection.md), [18](issues/18-protected-admission-and-attempt-binding.md) | A student can reconnect to the same attempt and receive the current server deadline without clearing a security suspension |
| [21: Staff exit and resume for one session (descoped)](issues/21-scoped-staff-exit-and-resume.md) | [20](issues/20-signed-status-and-authorized-deadline.md) | Descoped by ADR 0009: no staff authorization in production; emergency exit plus restart-and-reconcile |
| [22: Recover safely when a protected session fails](issues/22-independent-production-recovery.md) | [18](issues/18-protected-admission-and-attempt-binding.md) | A student can regain Windows controls during a failure and later reconcile the same attempt and durable work. |
| [23: Deliver lockdown audit events (needs decision)](issues/23-backend-audit-ingestion.md) | [14](issues/14-audit-upload-and-acknowledgement.md), [18](issues/18-protected-admission-and-attempt-binding.md) | To be decided: where audit events go without a backend ingestion endpoint |
| [24: Verify the protected Windows exam flow](issues/24-protected-windows-rollout-acceptance.md) | [15](issues/15-packaged-windows-acceptance.md), [16](issues/16-forced-password-change-before-preflight.md), [19](issues/19-backend-signed-submission-receipt.md), [21](issues/21-scoped-staff-exit-and-resume.md), [22](issues/22-independent-production-recovery.md), [23](issues/23-backend-audit-ingestion.md) | A complete protected exam can be demonstrated on a packaged Windows client against the target backend in a controlled environment. |

Tickets 16 and 17 can proceed in parallel given the existing demo pre-flight baseline. Ticket 18 gates the real-backend portion of ticket 04, which can still progress independently on demo fixtures.

Backend revision, 2026-11-13: the backend cannot be changed. Tickets 17–20 are rescoped so Electron main makes the authenticated calls itself instead of verifying backend-signed evidence; tickets 21 and 23 need a product decision (no backend staff or audit endpoints); 22 and 24 are retained with adjusted criteria.
