# 02: Signed exam policy and pre-flight results

**What to build:** A student retrieves staff-authorized exam policy and receives accessible, honest readiness results before restrictions begin. Deliver the policy service contract, desktop flow and isolated development fixture together; unsupported checks never masquerade as successful checks.

**Blocked by:** 01: Safe demo recovery harness.

**Status:** ready-for-agent

**Source:** [Accepted feature spec](../spec.md). Read its accepted decisions, glossary and linked ADRs before implementation. Preserve the confirmed public-behavior testing approach and safe-demo security boundary.

- [x] Keep sign-in, policy explanation and pre-flight outside lockdown, replacing packaged-startup kiosk behavior where necessary without enabling real restrictions yet.
- [x] Verify a versioned signed policy with pinned approved keys, bounded deterministic encoding, validity and exam/candidate scope before treating it as authoritative. Deny unsigned, tampered, expired, wrong-scope and unsupported-version policies.
- [x] Cover navigation/resource rules, required capabilities, forbidden applications, approved assistive tools, clipboard accommodations, profile and exit rules; the student cannot edit the authoritative policy.
- [x] Show pass, fail or unknown per check. Failed/missing/unknown required capabilities block entry; explicitly optional checks produce warnings and do not become passes. Confirmed forbidden conditions remain policy failures.
- [x] Explain clipboard clearing, reduced-protection warnings, recovery options and fixed demo duration accessibly before activation; preserve keyboard/NVDA navigation and existing device-check meaning.
- [x] Issue a bounded one-use service challenge and pre-flight identity; recheck volatile conditions before allowing entry. Concrete device/native observations arrive in their own tickets and remain visibly unavailable until implemented.
- [x] Add the policy retrieval/signing contract and separately keyed development service fixture. Never put staff signing keys in the desktop app or include development trust in production; document external production issuer/key-distribution dependencies honestly.
- [x] Exercise public pre-flight behavior, malformed/oversized payload and wrong-frame rejection, policy attacks and optional/required outcomes without asserting private implementation details; emergency recovery remains proven.

## Comments

- 2026-11-04: Published after the user approved the 15-ticket breakdown and blocking edges. Ready-for-agent denotes triage readiness; start only after the listed blockers are complete. No implementation or runtime acceptance is implied by this publication.

- 2026-11-04 implementation: main verifies bounded canonical Ed25519 policy envelopes using pinned keys and exam/candidate scope; typed prepare/request-entry bridge issues one-use pre-flight identities and rechecks volatile observations. Added accessible read-only policy/readiness preview and separate local signing fixture. All native observations remain visibly unknown, restrictions/admission remain disabled in the preview, and production trust fails closed pending external issuer/key distribution. See SIGNED_POLICY_CONTRACT.md for protocol, development setup, scope and validation limits. Standards review (2 findings) and spec review (1 finding) resolved and re-reviewed with no remaining blockers. New policy-screen NVDA/manual acceptance is not claimed; ticket 01 recovery acceptance remains unchanged.

- Final validation 2026-11-04: 60 test files / 425 tests passed outside the sandbox (existing token-vault temp-file limitation); typecheck, production build, package boundaries, nine boundary-checker fixtures and synchronized-UI integrity passed. Live local fixture HTTP/signature/scope smoke passed. Built production artifacts checked for empty trust, absent development public/private keys and absent fixture HTTP CSP permission. New manual NVDA checks remain unperformed.
