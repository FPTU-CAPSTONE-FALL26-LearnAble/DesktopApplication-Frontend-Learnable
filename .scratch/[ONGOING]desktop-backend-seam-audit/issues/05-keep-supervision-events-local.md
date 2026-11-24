# 05: Keep supervision events local

**What to build:** Nothing about a student's gestures or camera state is sent anywhere, and nothing in the app implies that staff can see it. Camera on and off are recorded on the student's own computer only.

**Blocked by:** None (can start immediately)

**Status:** done

**Source:** [Supervision events](../spec.md#supervision-events)

- [x] The gesture event call and the proctoring event call are removed, with their contracts and simulator handlers. No request is issued when a gesture is recognised or the camera turns on or off.
- [x] Camera on and camera off are recorded in main's bounded local audit, within the existing privacy exclusions and size cap (ADR 0011).
- [x] Gesture use is not logged anywhere.
- [x] Student-facing monitoring text says events are recorded on this computer and have not been received by the exam service. No text says or implies that an invigilator can see them.
- [x] Gesture input and the camera indicator behave exactly as before from the student's side.
- [x] Tests assert the absence of the outgoing requests and the presence of the local audit entries.
- [x] `npm run check` passes.

## Comments

- 2026-11-13. Published after the user approved the breakdown. The backend on `origin/main` has no route that could receive gesture or proctoring events.
- 2026-11-13. Implemented in 968e8d4. Main records `camera.on` / `camera.off` from the existing `camera:state` IPC (`src/main/audit/camera.ts`), from the trusted exam window only, at most 30 changes a minute, and drops a repeated off but keeps a repeated on (renderer reload). Window blur/focus reporting went with the proctoring call. The new wording lives in the security logging line, shown only while answering is suspended; nothing new was added next to the camera indicator. The unused `exam.proctoring.consent*` strings remain in the synced `en.ts` and must be removed in learnable-web.
