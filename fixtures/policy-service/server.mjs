// Explicitly unsafe local DEVELOPMENT fixture. Never deploy as an issuer.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { randomBytes, randomUUID, sign } from "node:crypto";
const key = readFileSync(new URL("./private.pem", import.meta.url));
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`)
      .join(",")}}`;
  return JSON.stringify(value);
}
const capabilities = [
  "input-restrictions",
  "single-display",
  "vm-detection",
  "forbidden-applications",
  "capture-exclusion",
  "clipboard-clear",
];
const policies = new Map(),
  attempts = new Map(),
  sessions = new Map(),
  requests = new Map(),
  candidateExams = new Map();
let outageUntil = 0;
const duration = Number(process.env.POLICY_FIXTURE_ATTEMPT_MS ?? 140000);
const question = {
  id: "demo-question",
  kind: "single",
  stem: "Which device is used to type text?",
  options: [
    { id: "monitor", letter: "A", text: "Monitor" },
    { id: "keyboard", letter: "B", text: "Keyboard" },
  ],
};
const iso = (time) => new Date(time).toISOString();
function json(res, data) {
  res
    .writeHead(200, { "Content-Type": "application/json" })
    .end(JSON.stringify(data));
}
function finalize(attempt, now, reason) {
  attempt.receipt ??= {
    receiptId: randomUUID(),
    status: "Submitted",
    reason,
    submittedAt: reason === "Deadline" ? attempt.deadline : now,
    finalizedAt: now,
  };
  return attempt.receipt;
}
function checkDeadline(attempt, now) {
  if (now >= attempt.deadline) finalize(attempt, now, "Deadline");
}
function receive(req, res, action) {
  let body = "";
  req.on("data", (chunk) => {
    body += chunk;
    if (Buffer.byteLength(body) > 4096) req.destroy();
  });
  req.on("end", () => {
    try {
      action(JSON.parse(body));
    } catch {
      res.writeHead(409).end();
    }
  });
}
function examSession(req, res, attempt, action) {
  const now = Date.now();
  checkDeadline(attempt, now);
  const receipt = attempt.receipt;
  if (req.method === "GET" && !action) {
    return json(res, {
      sessionId: attempt.sessionId,
      examName: "Protected development exam",
      durationMinutes: Math.ceil(duration / 60000),
      endsAt: iso(attempt.deadline),
      serverTime: iso(now),
      submission: receipt
        ? { status: "submitted", submittedAt: iso(receipt.submittedAt) }
        : { status: "in_progress" },
    });
  }
  if (req.method === "GET" && action === "questions")
    return json(res, { questions: [question] });
  if (req.method === "PUT" && action === "answers") {
    return receive(req, res, (answer) => {
      checkDeadline(attempt, Date.now());
      if (
        attempt.receipt ||
        answer.questionId !== question.id ||
        !question.options.some((option) => option.id === answer.optionId) ||
        !Number.isFinite(Date.parse(answer.clientTimestamp))
      )
        throw new Error("Answer rejected");
      attempt.answer = answer;
      json(res, { saved: true });
    });
  }
  if (req.method === "POST" && action === "submit") {
    if (!/^[a-f0-9-]{36}$/.test(req.headers["idempotency-key"] ?? ""))
      return res.writeHead(400).end();
    return json(res, {
      submittedAt: iso(finalize(attempt, now, "Student").submittedAt),
    });
  }
  res.writeHead(404).end();
}
function document(value, purpose) {
  const payload = canonical(value),
    keyId = "development-only";
  return {
    keyId,
    payload,
    signature: sign(
      null,
      Buffer.from(`LearnAble/${purpose}/v1\n${keyId}\n${payload}`),
      key,
    ).toString("base64"),
  };
}
const server = createServer((req, res) => {
  if (
    ["http://localhost:5173", "http://127.0.0.1:5173"].includes(
      req.headers.origin,
    )
  )
    res.setHeader("Access-Control-Allow-Origin", req.headers.origin);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Methods", "GET, PUT, POST, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Idempotency-Key",
  );
  if (req.method === "OPTIONS") {
    res.writeHead(204).end();
    return;
  }
  const url = new URL(req.url, "http://127.0.0.1:4319");
  if (req.method === "GET" && url.pathname === "/exam-demo-attempt") {
    return json(res, {
      examId: candidateExams.get(url.searchParams.get("candidateId")) ?? null,
    });
  }
  // Development-only scenario controls. They exist so outage, extension and cancellation can be exercised on demand.
  if (req.method === "POST" && url.pathname === "/dev/outage") {
    const seconds = Number(url.searchParams.get("seconds"));
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > 600)
      return res.writeHead(400).end();
    outageUntil = Date.now() + seconds * 1000;
    return json(res, { outageUntil });
  }
  if (
    req.method === "POST" &&
    ["/dev/extend-attempt", "/dev/cancel-attempt"].includes(url.pathname)
  ) {
    const candidateId = url.searchParams.get("candidateId"),
      minutes = Number(url.searchParams.get("minutes") ?? 0);
    const attempt = [...attempts].find(
      ([scope]) => JSON.parse(scope)[1] === candidateId,
    )?.[1];
    if (!attempt || !Number.isFinite(minutes) || minutes < 0 || minutes > 240)
      return res.writeHead(404).end();
    if (url.pathname === "/dev/cancel-attempt") attempt.cancelled = true;
    else if (!attempt.receipt) attempt.deadline += minutes * 60000;
    return json(res, { deadline: attempt.deadline });
  }
  if (req.method === "POST" && url.pathname === "/reset-demo-attempt") {
    // Development convenience: forget one candidate's demo attempt so the demo can be repeated.
    const candidateId = url.searchParams.get("candidateId");
    if (!candidateId || !/^[a-zA-Z0-9_.:-]{1,128}$/.test(candidateId))
      return res.writeHead(400).end();
    candidateExams.delete(candidateId);
    for (const [scope, attempt] of attempts) {
      if (JSON.parse(scope)[1] !== candidateId) continue;
      attempts.delete(scope);
      sessions.delete(attempt.sessionId);
      for (const [id, request] of requests)
        if (request.attempt === attempt) requests.delete(id);
    }
    return json(res, { ok: true });
  }
  const sessionPath =
    /^\/exam-sessions\/([a-f0-9-]{36})(?:\/(questions|answers|submit))?$/.exec(
      url.pathname,
    );
  if (sessionPath) {
    const attempt = sessions.get(sessionPath[1]);
    if (!attempt) return res.writeHead(404).end();
    return examSession(req, res, attempt, sessionPath[2]);
  }
  if (req.method === "POST" && url.pathname === "/exam-submission-status") {
    return receive(req, res, ({ attemptId, ...binding }) => {
      const original = requests.get(binding.lockdownId);
      if (
        !original ||
        original.fingerprint !== canonical(binding) ||
        original.attempt.attemptId !== attemptId
      ) {
        return res.writeHead(404).end();
      }
      // Status only signs an existing receipt. Deadline finalization runs on the exam service routes.
      const { sessionId, deadline, receipt } = original.attempt;
      if (!receipt) return res.writeHead(404).end();
      const issuedAt = Date.now();
      json(
        res,
        document(
          {
            schemaVersion: 1,
            purpose: "exam-submission",
            ...binding,
            attemptId,
            sessionId,
            deadline,
            ...receipt,
            issuedAt,
            expiresAt: issuedAt + 60000,
          },
          "exam-submission",
        ),
      );
    });
  }
  if (req.method === "POST" && url.pathname === "/exam-session-status") {
    return receive(req, res, ({ attemptId, statusChallenge, ...binding }) => {
      // The status schema is strict and does not carry the policy challenge; it stays only in the lookup fingerprint.
      const { policyChallenge: _policyChallenge, ...statusFields } = binding;
      // Development outage switch: the service is unreachable to the client for a bounded time.
      if (Date.now() < outageUntil) return res.writeHead(503).end();
      if (
        typeof statusChallenge !== "string" ||
        !/^[a-f0-9]{64}$/.test(statusChallenge)
      )
        return res.writeHead(400).end();
      const original = requests.get(binding.lockdownId);
      if (
        !original ||
        original.fingerprint !== canonical(binding) ||
        original.attempt.attemptId !== attemptId
      )
        return res.writeHead(404).end();
      const now = Date.now();
      checkDeadline(original.attempt, now);
      const { deadline, receipt, cancelled } = original.attempt;
      // The signed status echoes the client's one-use challenge, so it cannot be reused for any other request.
      json(
        res,
        document(
          {
            schemaVersion: 1,
            purpose: "exam-status",
            ...statusFields,
            attemptId,
            challenge: statusChallenge,
            attemptState: cancelled
              ? "Cancelled"
              : receipt
                ? "Submitted"
                : "Active",
            deadline,
            issuedAt: now,
            expiresAt: now + 60000,
            serverTime: now,
          },
          "exam-status",
        ),
      );
    });
  }
  if (
    req.method === "POST" &&
    [
      "/exam-admission",
      "/exam-admission-status",
      "/exam-admission-recover",
    ].includes(url.pathname)
  ) {
    return receive(req, res, (binding) => {
      if (
        Object.keys(binding).sort().join(",") !==
          "candidateId,deviceChallenge,examId,lockdownId,policyChallenge,policyId,policyVersion" ||
        ![binding.examId, binding.candidateId].every(
          (v) => typeof v === "string" && /^[a-zA-Z0-9_.:-]{1,128}$/.test(v),
        ) ||
        !/^[a-f0-9-]{36}$/.test(binding.lockdownId) ||
        !/^[a-f0-9]{64}$/.test(binding.deviceChallenge) ||
        binding.policyId !== "development-demo" ||
        binding.policyVersion !== 1
      )
        throw new Error("Bad binding");
      const scope = JSON.stringify([binding.examId, binding.candidateId]);
      const fingerprint = canonical(binding);
      let original = requests.get(binding.lockdownId);
      if (original && original.fingerprint !== fingerprint)
        throw new Error("Identity reuse");
      if (!original) {
        if (url.pathname === "/exam-admission-status") {
          res.writeHead(404).end();
          return;
        }
        const policy = policies.get(scope);
        if (
          !policy ||
          policy.expiresAt <= Date.now() ||
          policy.challenge !== binding.policyChallenge ||
          policy.consumedBy
        )
          throw new Error("Fresh one-use policy challenge required");
        if (requests.size >= 128)
          throw new Error("Restart fixture to clear demo capacity");
        let attempt = attempts.get(scope);
        if (!attempt) {
          if (url.pathname === "/exam-admission-recover")
            return res.writeHead(404).end();
          if (candidateExams.has(binding.candidateId))
            throw new Error("Recover the candidate's existing demo");
          candidateExams.set(binding.candidateId, binding.examId);
          attempt = {
            sessionId: randomUUID(),
            attemptId: randomUUID(),
            deadline: Date.now() + duration,
          };
          attempts.set(scope, attempt);
          sessions.set(attempt.sessionId, attempt);
        }
        policy.consumedBy = binding.lockdownId;
        original = { fingerprint, attempt, policyExpiresAt: policy.expiresAt };
        requests.set(binding.lockdownId, original);
      }
      const now = Date.now();
      if (original.policyExpiresAt <= now) throw new Error("Expired policy");
      checkDeadline(original.attempt, now);
      const { sessionId, attemptId, deadline, receipt } = original.attempt;
      json(
        res,
        document(
          {
            schemaVersion: 1,
            purpose: "exam-admission",
            ...binding,
            sessionId,
            attemptId,
            deadline,
            ...(receipt ? { status: "Submitted" } : {}),
            issuedAt: now,
            expiresAt: now + 60000,
            serverTime: now,
          },
          "exam-admission",
        ),
      );
    });
  }
  const examId = url.searchParams.get("examId"),
    candidateId = url.searchParams.get("candidateId");
  if (
    req.method !== "GET" ||
    url.pathname !== "/policy" ||
    ![examId, candidateId].every(
      (v) => typeof v === "string" && /^[a-zA-Z0-9_.:-]{1,128}$/.test(v),
    )
  ) {
    res.writeHead(400).end();
    return;
  }
  const issuedAt = Date.now();
  if (policies.size >= 128) {
    res.writeHead(503).end();
    return;
  }
  const challenge = randomBytes(32).toString("hex");
  policies.set(JSON.stringify([examId, candidateId]), {
    expiresAt: issuedAt + 120000,
    challenge,
    consumedBy: null,
  });
  const payload = canonical({
    schemaVersion: 1,
    purpose: "exam-policy",
    policyId: "development-demo",
    version: 1,
    examId,
    candidateId,
    issuedAt,
    expiresAt: issuedAt + 120000,
    challenge,
    profile: "demo",
    navigation: {
      app: [
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm/",
        "https://rsms.me/",
      ],
      resources: [
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm/",
        "https://storage.googleapis.com/mediapipe-models/",
      ],
      api: ["http://127.0.0.1:4319/"],
      media: [],
      authentication: [],
    },
    capabilities: capabilities.map((id) => ({ id, required: false })),
    forbiddenApplications: ["example-forbidden.exe"],
    approvedAssistiveTools: ["nvda.exe"],
    clipboard: {
      clearOnEntry: true,
      allowCopy: false,
      allowPaste: false,
      accommodation:
        "Approved assistive tools remain available; no clipboard contents are collected.",
    },
    exit: {
      staffAuthorizationRequired: true,
      emergencyDemoExit: true,
      maxDemoSeconds: 300,
    },
  });
  const keyId = "development-only";
  const signature = sign(
    null,
    Buffer.from(`LearnAble/exam-policy/v1\n${keyId}\n${payload}`),
    key,
  ).toString("base64");
  res
    .writeHead(200, { "Content-Type": "application/json" })
    .end(JSON.stringify({ keyId, payload, signature }));
}).listen(Number(process.env.POLICY_FIXTURE_PORT ?? 4319), "127.0.0.1", () =>
  console.log(
    `DEVELOPMENT policy fixture: http://127.0.0.1:${server.address().port}/policy`,
  ),
);
