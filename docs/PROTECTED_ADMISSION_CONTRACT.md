# Protected admission

Fixture exam (version 1): a signed `exam-admission` document from the development issuer is presented to main, which verifies it against the pinned key.

Real schedule (version 2): main admits the student itself; see [ADR 0007](adr/0007-main-admits-the-student-to-the-attempt.md). There is no backend-signed admission document, no renderer-presented evidence and no lockdown header. Accepted limits are recorded in that ADR. The real exam profile remains disabled.
