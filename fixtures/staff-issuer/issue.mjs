// Explicitly unsafe local DEVELOPMENT staff tool. Never deploy as an issuer.
// Usage: node fixtures/staff-issuer/issue.mjs <challenge-code> <resume|exit> [validitySeconds] [serverTimeMs]
// The staff tool runs on a separate trusted device; the student app only ever holds the public key.
import { readFileSync } from "node:fs";
import { randomBytes, randomUUID, sign } from "node:crypto";

const key = readFileSync(new URL("./private.pem", import.meta.url));
const keyId = "staff-development-only";
const [challengeCode, action, validity = "300", serverTime] =
  process.argv.slice(2);
const fromB64url = (text) => Buffer.from(text, "base64url").toString("utf8");
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`)
      .join(",")}}`;
  return JSON.stringify(value);
}
if (
  !challengeCode?.startsWith("LA-CHAL1.") ||
  challengeCode.length > 2048 ||
  !["resume", "exit"].includes(action)
) {
  console.error(
    "Usage: issue.mjs <LA-CHAL1.challenge> <resume|exit> [validitySeconds<=600] [serverTimeMs]",
  );
  process.exit(2);
}
const challenge = JSON.parse(
  fromB64url(challengeCode.slice("LA-CHAL1.".length)),
);
const seconds = Math.min(600, Math.max(1, Number(validity)));
const issuedAt = serverTime ? Number(serverTime) : Date.now();
const payload = canonical({
  schemaVersion: 1,
  purpose: "staff-authorization",
  action,
  authorizationId: `dev-${randomUUID()}`,
  nonce: randomBytes(16).toString("hex"),
  issuer: "development-staff",
  lockdownId: challenge.lockdownId,
  attemptId: challenge.attemptId,
  deviceChallenge: challenge.deviceChallenge,
  policyId: challenge.policyId,
  policyVersion: challenge.policyVersion,
  reasons: action === "resume" ? challenge.reasons : [],
  issuedAt,
  expiresAt: issuedAt + seconds * 1000,
});
const signature = sign(
  null,
  Buffer.from(`LearnAble/staff-authorization/v1\n${keyId}\n${payload}`),
  key,
).toString("base64");
console.log(
  `LA-STAFF1.${Buffer.from(JSON.stringify({ keyId, payload, signature })).toString("base64url")}`,
);
