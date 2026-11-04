// Explicitly unsafe local DEVELOPMENT fixture. Never deploy as an issuer.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { randomBytes, randomUUID, sign } from "node:crypto";
const key = readFileSync(new URL("./private.pem", import.meta.url));
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
}
const capabilities = ["input-restrictions", "single-display", "vm-detection", "forbidden-applications", "capture-exclusion", "clipboard-clear"];
const policies = new Map(), attempts = new Map(), requests = new Map();
function document(value, purpose) {
  const payload = canonical(value), keyId = "development-only";
  return { keyId, payload, signature: sign(null, Buffer.from(`LearnAble/${purpose}/v1\n${keyId}\n${payload}`), key).toString("base64") };
}
const server = createServer((req, res) => {
  if (["http://localhost:5173", "http://127.0.0.1:5173"].includes(req.headers.origin)) res.setHeader("Access-Control-Allow-Origin", req.headers.origin);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") { res.writeHead(204).end(); return; }
  const url = new URL(req.url, "http://127.0.0.1:4319");
  if (req.method === "POST" && ["/exam-admission", "/exam-admission-status"].includes(url.pathname)) {
    let body = "";
    req.on("data", chunk => { body += chunk; if (Buffer.byteLength(body) > 4096) req.destroy(); });
    req.on("end", () => {
      try {
        const binding = JSON.parse(body);
        if (Object.keys(binding).sort().join(",") !== "candidateId,deviceChallenge,examId,lockdownId,policyChallenge,policyId,policyVersion" || ![binding.examId, binding.candidateId].every(v => typeof v === "string" && /^[a-zA-Z0-9_.:-]{1,128}$/.test(v)) || !/^[a-f0-9-]{36}$/.test(binding.lockdownId) || !/^[a-f0-9]{64}$/.test(binding.deviceChallenge) || binding.policyId !== "development-demo" || binding.policyVersion !== 1) throw new Error("Bad binding");
        const scope = JSON.stringify([binding.examId, binding.candidateId]);
        const fingerprint = canonical(binding);
        let original = requests.get(binding.lockdownId);
        if (original && original.fingerprint !== fingerprint) throw new Error("Identity reuse");
        if (!original) {
          if (url.pathname === "/exam-admission-status") { res.writeHead(404).end(); return; }
          const policy = policies.get(scope);
          if (!policy || policy.expiresAt <= Date.now() || policy.challenge !== binding.policyChallenge || policy.consumedBy) throw new Error("Fresh one-use policy challenge required");
          if (requests.size >= 128) throw new Error("Restart fixture to clear demo capacity");
          let attempt = attempts.get(scope);
          if (!attempt) { attempt = { sessionId: randomUUID(), attemptId: randomUUID(), deadline: Date.now() + 1800000 }; attempts.set(scope, attempt); }
          if (attempt.deadline <= Date.now()) throw new Error("Existing deadline expired");
          policy.consumedBy = binding.lockdownId;
          original = { fingerprint, attempt, policyExpiresAt: policy.expiresAt }; requests.set(binding.lockdownId, original);
        }
        const now = Date.now();
        if (original.attempt.deadline <= now || original.policyExpiresAt <= now) throw new Error("Expired attempt or policy");
        const value = document({ schemaVersion: 1, purpose: "exam-admission", ...binding, ...original.attempt, issuedAt: now, expiresAt: now + 60000, serverTime: now }, "exam-admission");
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(value));
      } catch { res.writeHead(409).end(); }
    });
    return;
  }
  const examId = url.searchParams.get("examId"), candidateId = url.searchParams.get("candidateId");
  if (req.method !== "GET" || url.pathname !== "/policy" || ![examId, candidateId].every(v => typeof v === "string" && /^[a-zA-Z0-9_.:-]{1,128}$/.test(v))) { res.writeHead(400).end(); return; }
  const issuedAt = Date.now();
  if (policies.size >= 128) { res.writeHead(503).end(); return; }
  const challenge = randomBytes(32).toString("hex");
  policies.set(JSON.stringify([examId, candidateId]), { expiresAt: issuedAt + 120000, challenge, consumedBy: null });
  const payload = canonical({ schemaVersion: 1, purpose: "exam-policy", policyId: "development-demo", version: 1, examId, candidateId, issuedAt, expiresAt: issuedAt + 120000, challenge, profile: "demo", navigation: { app: ["learnable://exam"], resources: [], api: [], media: [], authentication: [] }, capabilities: capabilities.map(id => ({ id, required: false })), forbiddenApplications: ["example-forbidden.exe"], approvedAssistiveTools: ["nvda.exe"], clipboard: { clearOnEntry: true, allowCopy: false, allowPaste: false, accommodation: "Approved assistive tools remain available; no clipboard contents are collected." }, exit: { staffAuthorizationRequired: true, emergencyDemoExit: true, maxDemoSeconds: 300 } });
  const keyId = "development-only";
  const signature = sign(null, Buffer.from(`LearnAble/exam-policy/v1\n${keyId}\n${payload}`), key).toString("base64");
  res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ keyId, payload, signature }));
}).listen(Number(process.env.POLICY_FIXTURE_PORT ?? 4319), "127.0.0.1", () => console.log(`DEVELOPMENT policy fixture: http://127.0.0.1:${server.address().port}/policy`));
