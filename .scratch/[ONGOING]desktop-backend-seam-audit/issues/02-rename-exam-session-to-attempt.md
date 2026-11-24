# 02: Rename "exam session" to "attempt" in code

**What to build:** Code uses the glossary's word. The type and identifiers that wrap an attempt under the retired "exam session" name are renamed to "attempt", so new work stops inheriting the old term. No behaviour changes.

**Blocked by:** [01](01-remove-legacy-enrollment-flow.md)

**Status:** done

**Source:** [Removal of dead paths](../spec.md#removal-of-dead-paths)

- [ ] The domain type that wraps an attempt for the player, and its identifier field, are renamed to use "attempt" throughout the exam window, shared contracts and tests.
- [ ] "Lockdown session" names are left alone; it is a separate glossary term with its own lifecycle.
- [ ] Names that belong to the development fixture's synthetic exam-session routes may keep "session" where they describe that fixture's wire format.
- [ ] Persisted local data keyed by the old name is still read after the rename: an answer journal or pending submission written before the rename is recovered, not orphaned.
- [ ] No student-facing text, announcement or request changes.
- [ ] `npm run check` passes.

## Comments

- 2026-11-13. Published after the user approved the breakdown. Ordered after 01 so the rename does not touch code that 01 deletes.
- 2026-11-13. Marked done at the user's request. Implemented in 7b9f85c. The acceptance boxes were not re-verified one by one and stay unticked.
