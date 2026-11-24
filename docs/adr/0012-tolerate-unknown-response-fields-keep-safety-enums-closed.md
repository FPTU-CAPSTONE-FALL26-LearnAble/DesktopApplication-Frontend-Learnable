# Tolerate unknown response fields, keep safety enums closed

Accepted 2026-11-13. Resolves seam audit ticket 04 ("contract tolerance" in the seam audit spec). Builds on [ADR 0006](0006-main-reads-existing-backend-and-owns-local-schedule-policy.md) and [ADR 0007](0007-main-admits-the-student-to-the-attempt.md): main and the exam window parse the same attempt contract.

The attempt snapshot, submission receipt, answer acknowledgment, submission result and operation status responses were parsed so that any field the desktop did not define made the whole response invalid. The backend ships additive changes routinely; for example, the schedule response gained `invigilationSlotId` on 2026-11-08. Under strict parsing, one such release makes every attempt unloadable in the middle of a running exam, and the student cannot save or submit. Two principles pull against each other here:

1. The desktop never acts on something it does not understand.
2. An additive backend change must never break a running exam.

We resolve this by the kind of change:

- **Unknown fields are ignored and dropped at every nesting level.** The parsed value contains only fields the desktop defines, so nothing it does not understand reaches the player, the answer journal, the submission journal or main's release decision. Dropping a field the desktop never reads cannot change what it does.
- **Closed enums stay closed.** An unknown value of attempt status, question type, answer kind, final-answer outcome or submission reason still makes the response invalid. These values decide what the student may do (answer, submit, leave lockdown), so an unknown value is a change in meaning. Guessing it would mean acting on something the desktop does not understand.
- **Every cross-field consistency check is kept.** These are unique identities, a receipt that matches its snapshot, revisions that line up, a deadline after the start, and an answer that matches its question type. A wrong type or a missing known field still fails.
- **Answer-key fields are refused by name.** `referenceAnswer` on a question and `isCorrect` on an option are fields the exam service holds for grading. They are known fields, not unknown ones. The desktop refuses any snapshot that carries a value in them rather than silently dropping an answer-key leak; an absent or null field is accepted.
- **Requests stay closed.** Request bodies are built from closed types and validated with no extra properties, so the desktop never sends more than it means.

The contract gate checks this decision: on a copy of a fresh provider export, adding an unknown field everywhere in a start response must pass both the HTTP consumer and simulated-wire tests, while a changed closed enum, a wrong type for a known field or a changed route must fail both. The simulator may omit a field the provider added, but it may never invent one.

## Accepted limits

- An additive change that is meant to change behaviour, such as a new flag that restricts the student, is silently ignored until the desktop learns it. The backend must express a change in meaning through a closed value (a new status or reason) for the desktop to stop, not through a new optional field.
- A new enum value still stops the exam for every student until the desktop is updated. This is deliberate for the values above. Entry status has its own fallback (ticket 10) because an unknown entry state only delays entry and never acts on an attempt.
- The simulator parity check no longer proves the simulator emits every provider field. Known fields are still required by the schemas that parse simulator output in integration tests.
