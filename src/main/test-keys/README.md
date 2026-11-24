# Test-only signing keys

Ed25519 key pairs that unit tests use to sign schema-v1 policy and staff documents.
They are never compiled into any build (`__POLICY_KEYS__` and `__STAFF_KEYS__` are always `{}`).
`scripts/verify-package-trust.mjs` fails if either public key appears in a built app.
Delete this folder once the main-process v1 paths are removed (audit item R4).
