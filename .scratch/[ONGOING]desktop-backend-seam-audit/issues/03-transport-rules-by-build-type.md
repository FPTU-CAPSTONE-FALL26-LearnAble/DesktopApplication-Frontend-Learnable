# 03: Transport rules by build type

**What to build:** A developer can run main-owned calls (schedule review, admission, attempt polling, receipt confirmation) against an HTTP test server they have explicitly named, while a packaged build still refuses anything but HTTPS. A misconfigured API root is reported at startup instead of surfacing later as "unavailable".

**Blocked by:** None (can start immediately)

**Status:** done

**Source:** [Transport and configuration](../spec.md#transport-and-configuration)

- [x] A packaged build requires an absolute HTTPS API root with no override of any kind.
- [x] A development build additionally accepts `http:` for hosts listed in a separate explicit allowlist setting. A host not on the list is still refused.
- [x] The HTTP allowance is compiled out of packaged builds in the same way as the development trust keys; a test or package check proves the packaged output contains no path that accepts HTTP.
- [x] Redirects stay refused and response bounds stay in place for both schemes.
- [x] When the simulator is off and the API root is relative or missing, startup reports a clear, specific message. When the simulator is on, a relative root keeps working for the exam window.
- [x] The example environment file and the compatibility document describe the allowlist setting and state that a packaged build needs TLS in front of the exam service.
- [ ] With the allowlist naming the test server, main's schedule review succeeds against it from a development build (manual check; record the result in Comments).
- [x] `npm run check` passes.

## Comments

- 2026-11-13. Published after the user approved the breakdown. The backend image binds plain HTTP on port 8080 and nothing terminates TLS, so main's HTTPS-only rule (ADR 0006) currently fails every main-owned call against the test server. Providing TLS is a deployment dependency and is out of scope.
- 2026-11-13. Implemented. `src/main/preflight/api-root.ts` holds the single root rule (HTTPS, or HTTP for `VITE_DEV_HTTP_API_HOSTS` hosts) used by the backend client and by a startup report on main's console. The allowlist is compiled to `{}` in production builds (`electron.vite.config.ts`) and ignored when packaged; `npm run test:package-trust` fails on the `development-http-only` marker (verified: built `out/main` passes, a probe file with the marker fails). The packaged bundle still contains the guarded HTTP branch of `checkApiRoot`, reachable only with a non-empty list. Docs: `docs/BACKEND_COMPATIBILITY.md` (Transport and API root), ADR 0006 and `docs/ROLLOUT_ACCEPTANCE.md` updated on disk (docs/ is gitignored). **Not done:** `.env.example` is deleted in the working tree (user WIP), so the setting is not described there yet; the manual schedule-review check against the HTTP test server has not been run.
- 2026-11-13. Follow-ups and manual results.
  - `.env.example` restored and now describes `VITE_DEV_HTTP_API_HOSTS` and the TLS requirement for packaged builds (dbf7ae5).
  - Found during the manual check: the exam window's CSP allowed only `https:` in `connect-src`, so sign-in to the HTTP test server failed before main was involved. The development-only CSP plugin now adds each allowlisted host; a production build keeps `connect-src 'self' ws: https:` (08894c4). The test server must also allow CORS from `http://localhost:5173`.
  - `npm run check`: 111 files / 1104 tests passed with the default `.env.local` (`VITE_USE_MSW=true`, `VITE_API_BASE_URL=/api/v1`). With the test-server values in `.env.local`, 41 renderer tests fail because they expect the simulator root. That is expected, not a regression.
  - **Manual check, schedule review against the HTTP test server (port 8080), development build:** with `VITE_USE_MSW=false`, an absolute `http://` root and the host on the allowlist, no startup message was printed. Sign-in succeeded and main's schedule review reached the server over HTTP. The server answered "No enrollment was found for you in this exam schedule" (404 from entry-status), because the student is not enrolled in the schedule used. The transport is therefore proven. A full review (rules and device readiness shown) still needs a schedule this student is enrolled and checked in to, so that box stays unticked until it is re-run.
  - An earlier attempt showed "The exam service could not be reached." That was a configuration error, not a defect: `.env.local` still had the simulator on with `/api/v1`, and the allowlisted address was a placeholder.
  - **Package check, with the test server named in `.env.local`:** `npm run build` then `npm run test:package-trust` reported PASS for `out/main`. The compiled allowlist is `{}`, the built `index.html` has `connect-src 'self' ws: https:`, and the simulator flag is `false`. The `app.asar` PASS came from an older `npm run dist` and is not evidence for this change. Launching a fresh `npm run dist` build against the HTTP root (expected: a startup refusal) was not run.
- 2026-11-13. Marked done at the user's request. The manual schedule-review box stays unticked: HTTP transport is proven, but a full review against a schedule the student is enrolled and checked in to has not been run.
