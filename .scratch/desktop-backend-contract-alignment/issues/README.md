# Desktop/backend alignment tickets

Source: [Approved spec](../spec.md)

Published 2026-11-06 using the to-tickets skill. The user approved this ten-ticket breakdown and its blocking edges. Each ticket has Status: ready-for-agent; this does not mean its blockers or implementation are complete.

| Ticket | Blocked by |
| --- | --- |
| [01: Sign in with the real backend](01-real-backend-sign-in.md) | None |
| [02: Show the student's exam schedules](02-student-exam-schedules.md) | 01 |
| [03: Follow server check-in and opening decisions](03-authoritative-exam-entry-status.md) | 02 |
| [04: Start or recover the correct attempt](04-start-and-recover-attempt.md) | 03 |
| [05: Save answers with durable operations](05-durable-answer-operations.md) | 04 |
| [06: Recover uncertain saves and revision conflicts](06-uncertain-save-and-conflict-recovery.md) | 05 |
| [07: Restore work after restart and migrate old records](07-restart-and-legacy-answer-recovery.md) | 06 |
| [08: Submit once and recover the receipt](08-durable-submission-and-receipt-recovery.md) | 06 |
| [09: Recover attempts finalized at the deadline](09-deadline-finalization-recovery.md) | 08 |
| [10: Verify the complete supported flow](10-complete-contract-compatibility-gate.md) | 07, 09 |

Backend scope clarification, 2026-11-06: only backend test code and test fixtures may change. Backend production code, response extensions, configuration, project/dependency files and schema changes are prohibited. Missing capabilities must be reported as blockers. The remaining scope decisions are now confirmed in the scope decision log.

Scope clarifications, 2026-11-06: unavailable exam details display Unknown; the first stage supports one active desktop, with multiple-device workflows deferred. No exclusive-device guarantee or server-enforced lock is included. See the completed scope decision log.

Final scope approved, 2026-11-06: completion is verified backend test-host compatibility; unverifiable legacy records are retained without replay or recovery tooling; unsupported papers block editing after creation without cancelling the attempt or resetting its deadline. Production protected entry remains a separate dependency. No application implementation has started.

Start with ticket 01. Work the frontier: a ticket can start when all listed blockers are complete. After 06, tickets 07 and 08 can proceed independently. Ticket 09 follows 08; ticket 10 waits for both 07 and 09. Earlier blockers are inherited through these edges.

Each ticket includes a complete verifiable behavior and its own contract tests. Ticket 10 combines those checks and completes the simulated-flow alignment; it is not the first testing ticket.

Production signing/admission dependencies stay explicit and are not new tickets in this approved scope. Ordinary HTTP compatibility does not establish protected production readiness.

No parent spec was changed by ticket publication.

