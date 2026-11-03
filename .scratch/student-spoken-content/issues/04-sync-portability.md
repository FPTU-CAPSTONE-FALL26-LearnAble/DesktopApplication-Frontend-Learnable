# Preserve shared snapshot integrity across Windows checkouts

Status: ready-for-agent
Lifecycle: resolved
Blocked by: 01
Spec: ../spec.md

Integration merge 54919f8 reproduces sync:check failure despite source branch and integrated shared tree/manifest matching in Git. core.autocrlf=true converts generated header line endings, invalidating raw-byte tree hash. Fix synchronization output/check-out policy so canonical shared text uses deterministic LF bytes and the manifest survives a fresh checkout. Preserve actual code and canonical provenance; no hand edits to shared copies. Prefer scoped .gitattributes plus deterministic script output. Regenerate from companion canonical source a35bc31 through the sync script; source owned by canonical companion branch remains unchanged. Do not normalize unrelated files or change checksum to ignore real edits.

Use existing failing sync:check command as regression reproducer, then verify a fresh Git checkout with core.autocrlf=true and sync:check. This operational validation supplements the approved app testing boundaries; no new test boundary needs test code. Read TDD skill, preserve vertical red/green evidence, commit and mark Lifecycle resolved. Merge integration tip before reporting.

## Comments

- 2026-11-03: Added for integration-discovered checkout portability failure; prerequisite for final acceptance.
- 2026-11-03: Resolved with scoped LF checkout attributes and deterministic LF header/source normalization in the sync script. Regenerated from canonical `spoken-web` commit `a35bc31920cc67bcd862ad23eed702c8d52b767a`; no canonical source changes. The generated shared tree is unchanged in Git (its blobs already used LF), while the manifest now records the deterministic LF bytes.

## Validation

- Red: existing `npm run sync:check` failed on integration `9d2c840` with `core.autocrlf=true`: manifest `621fc52c...`, checkout `6a992ce1...`.
- Green: explicit `npm run sync:ui -- D:\Study\2026_Fall\SEP490\.worktrees\spoken-web`, then `npm run sync:check` passed; canonical tree hash `3070d00321657d5a000274c68e907a82d7450f3cc8be6ccf227cedf4382335e9`.
- Fresh detached checkout of implementation `c58e8d2` created using `git -c core.autocrlf=true worktree add --detach ...` passed `npm run sync:check` with effective `core.autocrlf=true`. All 70 generated files contained LF bytes and matched canonical source after removing the generated header and normalizing source line endings.
- A disposable manual edit in that checkout made the unchanged raw-byte check fail with exit 1; restoring original bytes made it pass again. Disposable checkout was clean afterward. No new test seam or dependency was introduced; application source content is unchanged.
