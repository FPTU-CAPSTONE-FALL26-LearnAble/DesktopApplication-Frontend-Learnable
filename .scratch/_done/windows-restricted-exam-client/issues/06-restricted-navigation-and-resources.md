# 06: Restricted navigation and approved resources

**What to build:** A student can use approved exam resources while unauthorized navigation, external browsers and popups cannot provide an ordinary escape from the restricted session.

**Blocked by:** 03: Protected admission and fullscreen session.

**Status:** ready-for-agent

**Source:** [Accepted feature spec](../spec.md). Read its accepted decisions, glossary and linked ADRs before implementation. Preserve the confirmed public-behavior testing approach and safe-demo security boundary.

- [ ] Apply the verified per-session policy separately to document navigation and API/media/authentication/font/gesture-model/WebSocket resources; the permitted exam flow remains functional.
- [ ] Deny popups and external-browser launches during restrictions, replacing the existing automatic HTTPS external-opening behavior. Do not introduce a general arbitrary-URL browser.
- [ ] Validate canonical scheme, exact host/port and approved path semantics; reject hostname/path prefix tricks, prohibited schemes, unauthorized redirects, frames and downloads.
- [ ] Isolate approved resource views in restricted sessions without a privileged preload, inherited opener privileges or generic downloads; their content cannot invoke desktop bridge methods.
- [ ] Apply permission and navigation enforcement in main to every relevant view/session, rather than relying on disabled UI controls; policy cannot be widened by renderer requests.
- [ ] Present accessible blocked-resource feedback without exposing credential-bearing URLs, and emit redacted blocked-navigation observations.
- [ ] Preserve ordinary non-lockdown behavior where authorized; all views and related restrictions close/release safely during emergency cleanup.
- [ ] Test allowed-resource functionality and attack cases through browser/application boundaries, including resource-view IPC denial and redirects. Verify packaged Windows links do not launch an external browser under restrictions.

## Comments

- 2026-11-04: Published after the user approved the 15-ticket breakdown and blocking edges. Ready-for-agent denotes triage readiness; start only after the listed blockers are complete. No implementation or runtime acceptance is implied by this publication.
- 2026-11-12: Implemented on `feat/windows-restricted-exam-client`: canonical per-session resource policy, main-owned request/navigation/redirect/frame/popup/download enforcement, isolated resource views (no preload, own in-memory session), redacted `navigation.blocked` observations and accessible blocked notice. Automated tests cover attacks and IPC denial. **Not performed:** packaged-Windows check that links do not launch an external browser under restrictions, and NVDA/Narrator readout of the blocked notice. Dev fixture policy now lists MediaPipe, font and loopback issuer resources; real exam policies must list their API, media, auth, font and model hosts.
