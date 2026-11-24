# 01: Sign in with the real backend

Status: ready-for-agent
Blocked by: None (can start immediately)
Source: [Desktop and backend contract alignment spec](../spec.md)

**What to build:** A student can sign in through the desktop using the backend's actual login and current-user contracts. The app publishes authenticated state only after it has validated the student identity and persisted the token securely.

## Acceptance criteria

- [x] Send identifier and password to the existing login endpoint; decode the actual ApiResponse envelope and access-token expiry, then retrieve the current user through /auth/me.
- [x] Validate and map the current-user identity and Student role before publishing authenticated user state. A non-student account must not enter the student exam flow.
- [x] Keep envelope validation and stable error decoding at the HTTP seam. Preserve status and error codes; distinguish invalid credentials, authorization, malformed response, network failure and protected-storage failure.
- [x] Preserve serialized authentication and the existing encrypted token store. Do not introduce plaintext access-token or refresh-token persistence; do not retain refresh tokens merely because the response contains them.
- [x] Invalid or expired authentication returns the app to a valid authentication flow. Profile metadata alone does not authenticate. Authentication failure must not delete existing answer records.
- [x] Add a repeatable provider-to-consumer check for login and /auth/me: backend test-host cases include actual requests, statuses, serialized envelopes and role values, and desktop adapter tests consume those cases.
- [x] Verify successful sign-in and visible failure behavior through existing authentication/UI seams, including failure to persist the token. Do not replace the provider check with a manually authored desktop mock.
- [x] Scope any shared transport prefactoring to this working sign-in slice. Keep other callers passing without weakening validation; do not require a separate whole-repository rewrite before this ticket can land.

## Acceptance verification — 2026-11-06

All eight criteria are satisfied for this ticket's agreed test-host and desktop test seams. Reviewed desktop commits `503484b` and `53fe9f6`, and backend test commit `665bfc8`. The implementation files still match those commits at this acceptance check.

| Criterion                                     | Implementation and verification evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Real login and current user                | [Auth adapter](../../../src/renderer/api/auth.ts) sends `identifier` and `password`, decodes the response envelope and access-token expiry, and retrieves `/auth/me`. [Provider consumer tests](../../../src/renderer/api/auth.test.ts) verify the backend-produced email and student-code cases, request body, bearer header, response mapping and expired login response.                                                                                                                                                                                                                                       |
| 2. Validated student identity                 | [Auth schemas](../../../src/shared/contracts/auth.ts) validate nonempty user/university UUIDs, name, email and role. The adapter checks `Student` and the login/current-user university match. [Sign-in actions](../../../src/renderer/features/auth/actions.ts) validate `/auth/me` before secure persistence and publication. Adapter tests reject lecturer identities; [UI integration tests](../../../src/renderer/features/exam-day/routes/SignInRoute.integration.test.tsx) verify a lecturer cannot enter the flow.                                                                                        |
| 3. Transport validation and distinct failures | [Shared envelope schema](../../../src/shared/contracts/http.ts) and [HTTP client](../../../src/renderer/api/client.ts) retain HTTP status, supplied stable codes and error details. Auth adapter and UI tests cover invalid credentials, authorization, validation, malformed envelopes/identity, network errors and protected-storage errors. Login's actual backend rejection has no stable error code; the decoder does not invent one. Stable-code handling has a supplemental transport fault-injection test.                                                                                                |
| 4. Serialization and protected storage        | [Auth actions tests](../../../src/renderer/features/auth/actions.test.ts) verify secure-write ordering, failed persistence, startup initialization and queued login/logout. The existing [token store](../../../src/renderer/lib/auth/tokenStore.ts) and [encrypted vault](../../../src/main/secure-storage/tokenVault.ts) remain in use. The login schema strips the refresh token, and adapter tests assert it is absent. UI integration tests confirm no access token or authenticated profile is written to localStorage. Provider-export tokens are disposable test fixtures, not runtime token persistence. |
| 5. Invalid sessions and answer preservation   | Startup revalidates a stored token through `/auth/me`; profile metadata cannot authenticate. Protected HTTP 401 responses invalidate the matching session, and [runtime orchestration tests](../../../src/renderer/features/exam-day/runtime.test.ts) verify return to sign-in. UI integration tests cover restart rejection, protected-request rejection, a delayed old-session rejection, and retained IndexedDB answers after authentication/storage failures. Provider cases include an actually expired JWT rejected by the backend host.                                                                    |
| 6. Repeatable provider-to-consumer check      | [Backend provider test](../../../../Backend-LearnAble/tests/LearnAble.Tests/DesktopAuthContractTests.cs) exercises real login and `/auth/me` requests through the existing test host and exports actual statuses, serialized responses and role strings. [Contract gate](../../../scripts/check-auth-contract.mjs), run with `npm run test:contract:auth`, generates fresh temporary cases before desktop consumption and fails rather than falling back to cached cases. See [fixture documentation](../../../src/renderer/test/contracts/README.md).                                                            |
| 7. Visible sign-in outcomes                   | UI integration tests replay provider-produced responses through the real auth adapter/actions and sign-in screen, with the protected-storage bridge as the external persistence seam. They verify successful handoff and visible credential, validation, role, network, malformed-response and secure-write failures. Failure prevents flow entry, clears the password, and preserves pending answers. These tests supplement the provider check.                                                                                                                                                                 |
| 8. Bounded transport changes and regressions  | Envelope decoding is opt-in for this sign-in slice; other callers retain their schema validation. The full desktop suite passed, as did package-boundary and synchronized-UI checks. The backend diff contains only `DesktopAuthContractTests.cs`; no production backend or project/configuration changes were introduced.                                                                                                                                                                                                                                                                                        |

### Recorded verification

These results were executed during implementation on 2026-11-06 and checked against the saved logs for this acceptance update. No tests were rerun for this ticket-only edit.

- `npm run test:contract:auth`: backend provider test passed; all 26 desktop adapter/UI consumer tests passed against a fresh export.
- Final `npm test`: 499 tests passed across 65 files. The full run used filesystem permission for the existing encrypted-vault tests' temporary files.
- `dotnet test tests/LearnAble.Tests/LearnAble.Tests.csproj --no-build --no-restore --verbosity quiet`: 441 passed, 21 skipped, zero failed. Skipped tests are not counted as verified.
- `npm run typecheck`, `npm run check:boundaries`, `npm run sync:check`, `npm run build`, and backend `dotnet build LearnAble.BE.sln --no-restore --verbosity minimal`: passed. The backend build reported existing analyzer warnings.
- Standards review's envelope-schema ownership finding was corrected in `53fe9f6`; no unresolved Standards or Spec findings remained, including review of that final correction.
- Commits remain local; nothing was pushed. Verification establishes the agreed disposable backend test-host and desktop seams, not live deployment, PostgreSQL integration, or production protected exam admission.

## Scope and verification

The first stage supports one active desktop for taking and recovering an attempt. Multiple-device workflows and server-enforced exclusive-device locking are outside scope. This is a supported-use limit, not a guarantee that the existing backend rejects another desktop. Do not add device leases, handover, or concurrent-edit merging.

Follow the source spec's confirmed test seams: desktop HTTP adapters against backend test-host responses, supplemented by existing persistence seams for crash and retry behavior. Each slice includes its own provider/consumer checks and user-visible or controller behavior; testing is not deferred to the final ticket.

Backend changes are limited to test code and test fixtures. Do not change backend production code, DTOs/projections, routes, business rules, authorization, persistence/schema/migrations, project/dependency files, or application/build/deployment configuration. If a required backend capability is absent, report the specific blocker. Do not change the backend or fabricate provider success.

Preserve existing desktop ownership and consume the existing backend contract. Keep production signing, signed unlock authority, new question types and unrelated backend workflows outside this ticket. Test-host verification must not introduce an unsigned production entry path.

## Comments

- 2026-11-06: The user completed the scope interview. Apply the source spec's final scope contract and its stop conditions; no backend production changes or scope expansion are authorized.

- 2026-11-06: Published using the to-tickets skill after the user approved the ten-ticket breakdown and its blocking edges. Ready-for-agent is triage readiness; implementation can start only when this ticket's blockers are complete.

- 2026-11-06 acceptance check: Reviewed the committed implementation and recorded test evidence; marked all eight acceptance criteria complete and added the evidence mapping above. This records implementation completion without changing the triage-role vocabulary or expanding scope.
