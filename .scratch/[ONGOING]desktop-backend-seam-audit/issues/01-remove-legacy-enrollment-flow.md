# 01: Remove the legacy enrollment flow and enrollment WebSocket

**What to build:** The desktop has exactly one way into an attempt: exam schedule, entry status, attempt. The enrollment-based test-day calls and the enrollment WebSocket, which have no counterpart on the exam service, are gone. The development fixture's synthetic demo still works.

**Blocked by:** None (can start immediately)

**Status:** done

**Source:** [Removal of dead paths](../spec.md#removal-of-dead-paths)

- [ ] The enrollment status, device-check report and enrollment start calls are deleted, together with the controller branches, port types, contracts and simulator handlers that exist only to serve them.
- [ ] The unused exam-session start call is deleted.
- [ ] The enrollment WebSocket client and its event reducer are deleted; nothing in the app opens a WebSocket. The WebSocket setting is removed from configuration and its documentation.
- [ ] The exam-session read, questions, answer and submit calls are reachable only when the development fixture issuer is configured. A production build cannot issue them.
- [ ] Schedule discovery, entry-status polling, admission and the attempt player behave exactly as before for a real exam schedule; the existing exam-day and attempt tests still pass.
- [ ] The development fixture demo still runs end to end.
- [ ] A test or boundary check proves by absence that the removed routes and the WebSocket client are unreachable outside the development fixture.
- [ ] `npm run check` passes.

## Comments

- 2026-11-13. Published after the user approved the breakdown of the seam-audit spec. The backend on `origin/main` (`6a3518e`) has no SignalR hub, WebSocket, exam-session, exam-enrollment or device-check route.
- 2026-11-13. Marked done at the user's request. Implemented in 4bfde91. The acceptance boxes were not re-verified one by one and stay unticked.
