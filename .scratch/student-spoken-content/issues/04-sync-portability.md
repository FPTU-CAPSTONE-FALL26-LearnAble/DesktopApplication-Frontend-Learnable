# Preserve shared snapshot integrity across Windows checkouts

Status: ready-for-agent
Lifecycle: open
Blocked by: 01
Spec: ../spec.md

Integration merge 54919f8 reproduces sync:check failure despite source branch and integrated shared tree/manifest matching in Git. core.autocrlf=true converts generated header line endings, invalidating raw-byte tree hash. Fix synchronization output/check-out policy so canonical shared text uses deterministic LF bytes and the manifest survives a fresh checkout. Preserve actual code and canonical provenance; no hand edits to shared copies. Prefer scoped .gitattributes plus deterministic script output. Regenerate from companion canonical source a35bc31 through the sync script; source owned by canonical companion branch remains unchanged. Do not normalize unrelated files or change checksum to ignore real edits.

Use existing failing sync:check command as regression reproducer, then verify a fresh Git checkout with core.autocrlf=true and sync:check. This operational validation supplements the approved app testing boundaries; no new test boundary needs test code. Read TDD skill, preserve vertical red/green evidence, commit and mark Lifecycle resolved. Merge integration tip before reporting.

## Comments

- 2026-11-03: Added for integration-discovered checkout portability failure; prerequisite for final acceptance.
