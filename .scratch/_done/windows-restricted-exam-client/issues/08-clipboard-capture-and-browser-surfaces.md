# 08: Clipboard, capture and browser-surface restrictions

**What to build:** A student takes the exam with the agreed clipboard and browser-surface restrictions and supported capture protection, while approved accessibility accommodations and safe exit remain available.

**Blocked by:** 03: Protected admission and fullscreen session.

**Status:** ready-for-agent

**Source:** [Accepted feature spec](../spec.md). Read its accepted decisions, glossary and linked ADRs before implementation. Preserve the confirmed public-behavior testing approach and safe-demo security boundary.

- [ ] Explain destructive current-clipboard clearing before activation and perform it at arming; preserve approved app copy/paste accommodations from verified policy.
- [ ] Restrict app copy/cut/paste routes and browser clipboard permissions without continuously policing the global clipboard or changing Windows clipboard-history/cloud settings.
- [ ] Apply supported content-capture protection and restrict app print/capture routes. Describe actual coverage without claiming universal screenshot/camera prevention.
- [ ] Disable production DevTools, remote debugging, source-view and unauthorized context-menu actions, while preserving necessary accessible app actions.
- [ ] Suppress app-generated notifications, deny web notification permissions and provide Do Not Disturb guidance; do not promise arbitrary OS overlay suppression or persist notification-policy mutations.
- [ ] Report required/optional control coverage through readiness and runtime health; known control failures take the existing coordinator path and never block emergency recovery.
- [ ] Test policy accommodations, restricted app actions, privacy and cleanup behavior. Use disposable clipboard data and verify real packaged Windows/NVDA navigation and supported capture/Snipping Tool outcomes, recording limitations.

## Comments

- 2026-11-04: Published after the user approved the 15-ticket breakdown and blocking edges. Ready-for-agent denotes triage readiness; start only after the listed blockers are complete. No implementation or runtime acceptance is implied by this publication.

