# 04: Tolerate unknown response fields

**What to build:** A student's attempt still loads, saves and submits when the exam service adds information the desktop does not use. The desktop still refuses anything whose meaning it does not understand.

**Blocked by:** None (can start immediately)

**Status:** done

**Source:** [Contract tolerance](../spec.md#contract-tolerance)

- [x] Response schemas for the attempt snapshot, receipt, answer acknowledgment, submission result and operation status no longer reject unknown fields, at every nesting level.
- [x] Every cross-field consistency check is kept: unique identities, receipt matches snapshot, revisions line up, deadline after start, answer matches its question type.
- [x] These enums stay closed and an unknown value still blocks: attempt status, question type, answer kind, final-answer outcome, submission reason.
- [x] Request bodies are still built from closed types with no extra properties.
- [x] The contract gate gains two probes on a copy of a fresh provider export: adding an unknown response field must now pass in both the HTTP consumer and simulated-wire tests; changing a closed enum value must still fail in both.
- [x] The existing drift probes (wrong type for a known field, changed route) still fail as before.
- [x] A new ADR records the decision and its trade-off: never act on what the desktop does not understand, without letting an additive backend change break a running exam.
- [x] `npm run check` and `npm run test:contract` pass.

## Comments

- 2026-11-13. Published after the user approved the breakdown. Motivation: the schedule response gained `invigilationSlotId` on 2026-11-08 and the entry state gained `Absent` shortly after. The entry-state fallback itself is delivered by ticket 10.
- 2026-11-13. Implemented (ADR 0012). Response schemas strip unknown fields; request schema stays strict. `referenceAnswer` and `isCorrect` are still refused when they carry a value (absent or null is accepted). Simulator parity now lets the provider have fields the simulator omits, but never the reverse. Contract gate run against backend local `main` (379833c, contains the unpushed provider-test commits; `origin/main` has none), and all four probes behaved as required.
