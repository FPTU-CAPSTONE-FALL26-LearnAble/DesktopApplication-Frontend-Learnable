// Explicitly unsafe local DEVELOPMENT fixture. Never deploy as an issuer.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { randomBytes, sign } from "node:crypto";
const key = readFileSync(new URL("./private.pem", import.meta.url));
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
}
const capabilities = ["input-restrictions", "single-display", "vm-detection", "forbidden-applications", "capture-exclusion", "clipboard-clear"];
createServer((req, res) => {
  if (["http://localhost:5173", "http://127.0.0.1:5173"].includes(req.headers.origin)) res.setHeader("Access-Control-Allow-Origin", req.headers.origin);
  res.setHeader("Cache-Control", "no-store");
  const url = new URL(req.url, "http://127.0.0.1:4319");
  const examId = url.searchParams.get("examId"), candidateId = url.searchParams.get("candidateId");
  if (req.method !== "GET" || url.pathname !== "/policy" || ![examId, candidateId].every(v => typeof v === "string" && /^[a-zA-Z0-9_.:-]{1,128}$/.test(v))) { res.writeHead(400).end(); return; }
  const issuedAt = Date.now();
  const payload = canonical({ schemaVersion: 1, purpose: "exam-policy", policyId: "development-demo", version: 1, examId, candidateId, issuedAt, expiresAt: issuedAt + 120000, challenge: randomBytes(32).toString("hex"), profile: "demo", navigation: { app: ["learnable://exam"], resources: [], api: [], media: [], authentication: [] }, capabilities: capabilities.map(id => ({ id, required: false })), forbiddenApplications: ["example-forbidden.exe"], approvedAssistiveTools: ["nvda.exe"], clipboard: { clearOnEntry: true, allowCopy: false, allowPaste: false, accommodation: "Approved assistive tools remain available; no clipboard contents are collected." }, exit: { staffAuthorizationRequired: true, emergencyDemoExit: true, maxDemoSeconds: 300 } });
  const keyId = "development-only";
  const signature = sign(null, Buffer.from(`LearnAble/exam-policy/v1\n${keyId}\n${payload}`), key).toString("base64");
  res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ keyId, payload, signature }));
}).listen(4319, "127.0.0.1", () => console.log("DEVELOPMENT policy fixture: http://127.0.0.1:4319/policy"));
