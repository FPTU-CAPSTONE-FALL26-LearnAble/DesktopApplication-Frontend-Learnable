# Desktop ↔ backend overkill audit

Date: 2026-11-24 · Desktop: `develop` · Backend reference: `Backend-LearnAble` `main` (aca100a). `test/coding-contract-export` and `feat/coding-judge0` add no controllers beyond `main`.

**Scope (agreed):** flag code that invents a server protocol, or reports to endpoints the backend does not have. Local kiosk lockdown (window controls, input hook, forbidden-app and VM checks, watchdog lease, local audit store) is **kept**. Covers production code plus dev mocks/fixtures. Scripts, npm deps and `app/dev/demos` are out of scope.

> **Status 2026-11-24:** R1–R5 are done and committed on branch `chore/remove-signed-fixture-pipeline` (not pushed):
> - `fbc3c14` R1–R3: fixture services, renderer v1 pipeline, legacy player.
> - `f0b9b16` R4: signed admission/status/submission, staff and `admissionFailed` paths in main, preload and contracts; test keys deleted; the test bridge arms through the schedule path.
> - `d34ce65` R5: audit uploader, ingestion fixture and contract, `AuditUploadStatus`, and the store's acknowledgement cursor.
>
> Checks: `tsc -b` and boundaries pass, the boundary self-test passes 11/11, and vitest passes 1333/1333. The input-hook flake was fixed by raising its settle from 30 ms to 200 ms.
>
> Still open: R6 (the stale contract docs, which are gitignored) and the new ADR. `test:package-trust` fails on the stale dev builds in `out/` and `release/`; rebuild for production before trusting it.
> - The four PEM keys moved to `src/main/test-keys/` because the R4 main-process tests still sign with them. Delete that folder with R4.
> - `__POLICY_KEYS__` and `__STAFF_KEYS__` are now `{}` in every build, dev included.
> - Also removed: `scripts/verify-admission-fixture.mjs` and `scripts/verify-submission-restart.mjs` (they drove the deleted fixture server), and the `127.0.0.1:4319` dev CSP host.
> - `check:boundaries` now rejects `/exam-sessions` everywhere.
> - The orphan `/schedules/:id/policy` route (`SchedulePolicyRoute`) was left in place. It's v2, but nothing links to it.
> - R4–R6 are still open.

**Method:** listed every student-facing controller route on the backend, then traced every URL the desktop calls (`src/main`, `src/renderer/api`, features) and every IPC entry in `src/preload/index.ts` back to its callers.

---

## Summary

The desktop carries **two exam pipelines**:

| | Schema v1 — "signed fixture" | Schema v2 — "real schedule" |
|---|---|---|
| Policy | Ed25519-signed doc from `fixtures/policy-service` (:4319) | Built locally by main (`defaultSchedulePolicy`) |
| Admission | Signed evidence `POST /exam-admission*` | `POST /me/exam-schedules/{id}/attempt` |
| Answers / submit | `/exam-sessions/{id}/…` | `/exam-attempts/{id}/answers/…`, `/submit` |
| Liveness | Signed `POST /exam-session-status` | Polls `GET /exam-attempts/{id}` |
| Receipt | Signed `POST /exam-submission-status` | Main reads persisted attempt |
| Staff resume/exit | Signed staff code (`fixtures/staff-issuer`) | none |
| Backend support | **None of these routes exist** | All exist |

The team's own ADRs already concede this: [ADR 0006](../adr/0006-main-reads-existing-backend-and-owns-local-schedule-policy.md) ("only the isolated development fixture remains signed"), [ADR 0009](../adr/0009-no-staff-authorization-without-backend-support.md) (staff path fails closed in production) and [ADR 0011](../adr/0011-keep-lockdown-audit-local-without-backend-ingestion.md) (the uploader "stays in the tree as a tested contract"). Packaged builds compile `__POLICY_KEYS__ = {}` and `__STAFF_KEYS__ = {}` ([electron.vite.config.ts:21-22](../../electron.vite.config.ts)), so **every v1 path is unreachable in production.**

**Removable: about 3.4k lines of source plus about 4.3k lines across 26 test files**, along with two private-key fixtures.

---

## Removal candidates

Confidence levels:
- **High:** dead in packaged builds and no backend route exists.
- **Medium:** needs surgery inside a shared file.

### R1. Signed-policy & staff fixture servers. High
| Path | Lines | Notes |
|---|---|---|
| `fixtures/policy-service/` (server.mjs, README, **private.pem**, public.pem) | ~430 | Serves `/policy`, `/exam-admission*`, `/exam-session-status`, `/exam-submission-status`, `/exam-demo-attempt`, `/reset-demo-attempt`, `/exam-sessions/*`. No backend equivalent. |
| `fixtures/staff-issuer/` (issue.mjs, README, **private.pem**, public.pem) | ~60 | Mints staff resume/exit codes. Backend has no staff authorization (ADR 0009). |
| `electron.vite.config.ts:21-22` | 2 | `__STAFF_KEYS__` / `__POLICY_KEYS__` read these PEMs. Replace with nothing. |
| `.env.example` "Local Policy & Admission Fixture" block | ~10 | `VITE_POLICY_FIXTURE`, `POLICY_FIXTURE_*`. |

**Keep** `fixtures/backend-mock/`: it mirrors real backend routes (`/auth/*`, `/me/exam-schedules`, preferences, gestures) and only adds `/dev/*` control routes.

### R2. Renderer: v1 signed-evidence transport. High
| Path | Lines | What to remove |
|---|---|---|
| `src/renderer/api/policy.ts` | 37 | Entire file (`retrievePolicy` → `127.0.0.1:4319/policy`). |
| `src/renderer/api/exam.ts` | 54 | Entire file. Its own header says "the exam service has no such routes". |
| `src/renderer/api/admission.ts` | ~110 of 142 | `developmentIssuer`, `getDevelopmentAttemptScope`, `resetDevelopmentAttempt`, `requestEvidence`, `evidence`, `pollServiceStatus`, `refreshServiceTime`, `runAdmission`, `admitProtected`, the v1 branch of `verifyProtectedSubmission`. Keep the v2 schedule admission helpers and `ServiceUnreachableError` if still used. |
| `src/renderer/app/routes/PreflightRoute.tsx` + `/preflight/:attemptId?` route in `app/router.tsx` | 51 | Dev-fixture-only entry screen. |
| `src/renderer/app/ServiceConnectivity.tsx` | ~30 of 65 | Signed-status polling loop (returns early unless `schemaVersion === 1`). Keep the connectivity banner if v2 uses it. |
| `src/renderer/app/SuspensionPanel.tsx` | ~40 of 131 | Staff-challenge textarea and resume/staff-exit code entry. Production never gets a `staffChallenge`. |
| `src/renderer/app/PreflightPanel.tsx` | ~40 of 159 | The `retrieve`/signed `prepare` branch. Keep the `prepareSchedule` branch used by `ProtectedStartRoute`. |
| `src/renderer/features/exam-taking/components/VerifiedRelease.tsx` | few | The `demoSession` prop and "Signed submission" wording. |
| `src/renderer/app/DemoRecoveryPanel.tsx` | small | Only the `#/preflight` "Review signed policy" link. The panel itself stays: demo recovery is the local lease (see Keep). |

### R3. Renderer: legacy exam player (served only by the fixture's `/exam-sessions`). High
`ExamRoute` falls through to `LegacyExamRoute` whenever it is not a `backendAttempt`.

| Path | Lines |
|---|---|
| `features/exam-taking/routes/ExamRoute.tsx`: `LegacyExamRoute` + `ExamFlow` legacy wiring | ~150 of 213 (`ExamRoute` becomes a thin wrapper around `BackendAttemptRoute`, or is deleted) |
| `features/exam-taking/api/useAttempt.ts` | 27 |
| `features/exam-taking/hooks/useAutoSave.ts` | 58 |
| `features/exam-taking/hooks/useSubmission.ts` | 58 |
| `features/exam-taking/machine/submissionController.ts` | only importer is `useSubmission` |
| `features/exam-taking/persistence/attemptStorage.ts` | verify: still imported by `ExamReceipt`. Remove only the legacy-intent parts. |
| `lib/autosave/queue.ts` (+ test) | 166 (only importer is legacy `useAutoSave`) |
| `lib/autosave/answerStorage.ts` | `LegacyAnswersNeedOwnership` and the legacy key format. The rest is shared with `backendAnswerStorage`. |
| `shared/contracts/exam.ts` | `fixtureExamSessionSchema`, `questionsResponseSchema`, `saveAnswerResponseSchema`, `submitResponseSchema` (check for other users) |

### R4. Main process: v1 signed authority. High / Medium
| Path | Lines | What to remove |
|---|---|---|
| `src/main/lockdown/coordinator.ts` | ~200 of 709 | `presentAdmission` (v1), `presentSubmission`, `presentSessionStatus`, `requestResume`, `requestStaffExit`, `authorize`/`consume`/`denied`, `challenge()` / `staffChallenge`, `statusChallenge` issuance, `staffKeys`/`keys` ports. Keep `admitSchedule`, `startPolling`, `confirmSubmission`, the trusted clock (v2 anchors it from `attempt.serverTime`), suspensions and release. |
| `src/main/preflight/coordinator.ts` | ~30 | `verifyPolicy`, `prepare` (signed), `usedChallenges`, `keys` port. Keep `prepareSchedule` + `defaultSchedulePolicy`. |
| `src/main/security/signed-document.ts` | ~40 | Entire file once R4 lands. Its only callers are the v1 paths above. |
| `src/main/lockdown/test-bridge.ts` | 60 | Test helper that signs with `fixtures/policy-service/private.pem`. Rewrite the tests that need it against v2. |
| `src/main/lockdown/ipc.ts`, `src/preload/index.ts`, `shared/contracts/lockdown.ts` | ~40 | IPC channels `admission`, `submission`, `status`, `resume`, `staffExit`, plus `preflight.prepare`. |
| `shared/contracts/staff-authorization.ts` | 68 | Entire file. |
| `shared/contracts/preflight.ts` | partial | `examPolicySchema`, `examScopeSchema`, `envelopeSchema`, `SignedPolicy` (keep schedule types). |
| `src/main/index.ts:36-37, 59, 102` | few | `__POLICY_KEYS__` / `__STAFF_KEYS__` declarations and ports. |

### R5. Audit upload to a nonexistent ingestion service. High
| Path | Lines |
|---|---|
| `src/main/audit/uploader.ts` | not wired in `index.ts` (ADR 0011) |
| `src/main/audit/ingestion-fixture.ts` | in-memory stand-in for "ticket 23" service |
| `src/main/audit/upload.test.ts` | |
| `shared/contracts/audit-ingestion.ts` | 48 |
| `docs/AUDIT_INGESTION_CONTRACT.md` | doc for a service the backend won't build |
| `AuditUploadStatus` in `shared/contracts/lockdown.ts` + UI wording | check `SuspensionPanel` "fixture uploader" comment |

Keep `audit/store.ts`, `node-files.ts`, `camera.ts`. That's the local diagnostic log.

### R6. Docs that describe removed protocols. Medium
Mark these superseded, or delete them with R1–R5: `docs/SIGNED_POLICY_CONTRACT.md`, `PROTECTED_ADMISSION_CONTRACT.md`, `SESSION_STATUS_CONTRACT.md`, `EXAM_SUBMISSION_CONTRACT.md` (signed parts), `AUDIT_INGESTION_CONTRACT.md`, `fixtures/*/README.md`. Add one ADR, "Remove schema-v1 signed fixture pipeline", that supersedes the remaining v1 clauses of ADR 0004.

---

## Keep: local-only by design, or backed by real endpoints

| Module | Why it stays |
|---|---|
| `main/session`, `main/secure-storage` | Real `/auth/refresh-token`, `/auth/logout`, token vault (ADR 0013). |
| `main/preflight/schedule-source.ts`, `main/lockdown/admission-source.ts` | Real `entry-status`, `/attempt`, `/auth/me`. |
| `main/lockdown/window-controls.ts`, `main/input`, `main/processes` + `native/exam-companion`, `main/vm` | Local kiosk enforcement, kept by scope. |
| `main/demo-recovery` + `native/demo-watchdog` | Not demo-only, despite the name: `lockdown.coordinator` arms every session behind this lease (ADR 0010, production lease). Consider renaming to `recovery-lease`. |
| `main/navigation`, `main/surfaces`, `main/security/trusted-time.ts` | Local controls. The trusted clock is used by v2. |
| `renderer/api/{auth,attempt,activity,recording,coding,testDay,preferences,gestureConfiguration,client}.ts` | All map to existing routes. |
| `renderer/api/*ProviderFixtures.ts`, `renderer/test/contracts/*.provider.json` | Test-only. They mirror real backend contracts. |
| `fixtures/backend-mock` | Mirrors real routes. |

---

## Not overkill, but worth flagging (gaps the other way)

ADRs 0009 and 0011 were written on 2026-11-13, when "the backend cannot be changed" and had no telemetry. Since then the backend has **added** student endpoints that the desktop doesn't call:

| Backend route (added) | Desktop status |
|---|---|
| `POST exam-attempts/{id}/activity-sessions`, `POST …/activities/batch` (2026-11-15). Event types include `ExamWindowFocusLost/Gained`, `FullscreenExited/Entered`, `CopyAttempted`/`PasteAttempted`, `ForegroundAppChanged`, `MonitoredAppStarted/Stopped`, `NetworkDisconnected`, `AppSessionRecovered` | **Not called.** Only consent is wired (`api/activity.ts`). The local audit (R5) records the same signals and sends them nowhere. |
| `POST exam-attempts/{id}/monitoring/heartbeat` (2026-11-16) | **Not called.** Lecturer live monitoring will show desktop students as silent. |
| `POST exam-attempts/{id}/recordings`, segment upload-url / complete | **Not called.** Only recording consent is wired. |
| Practice coding routes `me/practice-sessions/…/code-runs` | Not called (may be out of desktop scope). |

So instead of reviving the custom ingestion contract (R5), the local audit events should map onto `activities/batch`, and ADR 0011 should be revisited. That's a separate feature, not part of this removal.

---

## Suggested removal order (if you proceed later)

Each step on its own commit, run `npm run check` after each:
1. **R1 + R2 + R3:** delete the fixtures and the renderer v1 paths. This is safest because nothing in production reaches them.
2. **R4:** strip the v1 branches from the main coordinators and IPC/preload/contracts. Port the useful v1 tests (`staff-authorization`, `connectivity`, `submission-receipt`, `production-recovery`) to v2, or drop them.
3. **R5 + R6:** remove the uploader and ingestion fixture, update the docs, and write the superseding ADR.

Risk: the 26 test files that import the fixture keys, `test-bridge` or v1 APIs (~4.3k lines) will need deleting or porting. Expect step 2 to be the largest diff.
