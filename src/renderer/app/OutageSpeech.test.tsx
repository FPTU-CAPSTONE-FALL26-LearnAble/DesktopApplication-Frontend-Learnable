import "fake-indexeddb/auto";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { LockdownState } from "@shared/contracts/lockdown";
import type { SubmissionRequest } from "@shared/domain/attempt";
import { serverClock } from "@/lib/time/serverClock";
import { ExamRoute } from "@/features/exam-taking";
import { ServiceConnectivity } from "./ServiceConnectivity";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string; request: SubmissionRequest }[] };
const cases = __ATTEMPT_PROVIDER_CASES__.cases;
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

// Version 2: the banner does not poll, so the test drives connectivity directly.
const admission = { schemaVersion: 2, purpose: "exam-admission", sessionId: "s", candidateId: "c", examId: "e", attemptId: "a", lockdownId: "00000000-0000-4000-8000-000000000001", deviceChallenge: "a".repeat(64), policyChallenge: "b".repeat(64), policyId: "p", policyVersion: 1, issuedAt: 0, expiresAt: 60000, serverTime: 0, deadline: 1_800_000 } as const;
const lockdown = (connectivity: LockdownState["connectivity"]) => ({ phase: "Active", sequence: 5, lockdownId: admission.lockdownId, deviceChallenge: admission.deviceChallenge, policyChallenge: admission.policyChallenge, examId: "e", candidateId: "c", policyId: "p", policyVersion: 1, demoDeadline: 300000, admission, canAnswer: true, reason: null, suspensions: [], detectedApplications: [], staffChallenge: null, connectivity, statusChallenge: null, graceEndsAt: null }) as unknown as LockdownState;

function outageServer() {
  const created = cases.find(c => c.name === "single-created")!, save = cases.find(c => c.name === "single-save")!;
  const absent = cases.find(c => c.name === "single-operation-absent")!;
  const data = JSON.parse(created.response).data;
  serverClock.sync(data.serverNow, Date.now(), Date.now());
  const server = { online: true, data };
  vi.stubGlobal("fetch", vi.fn<typeof fetch>(async (url, init) => {
    if (!server.online) throw new TypeError("lost");
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (init?.method === "PUT") {
      const ack = JSON.parse(save.response);
      ack.data = { ...ack.data, operationId: body.operationId, acceptedRevision: body.revision };
      return new Response(JSON.stringify(ack));
    }
    if (String(url).endsWith("/operations/status")) {
      const status = JSON.parse(absent.response);
      status.data.operations[0].operationId = body.operationIds[0];
      return new Response(JSON.stringify(status));
    }
    return new Response(created.response);
  }));
  return server;
}

function renderExam(attemptId: string, element: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${attemptId}`]}><Routes>
    <Route path="/thi/:attemptId" element={element} />
  </Routes></MemoryRouter></QueryClientProvider>);
  return client;
}

const outageRegions = () => [...document.querySelectorAll('[role="status"], [role="alert"], [aria-live]')]
  .filter(node => node.getAttribute("aria-live") !== "off" && /cannot be reached|interrupted/.test(node.textContent ?? ""));

it("speaks an outage once when the lockdown banner already reports it", async () => {
  const server = outageServer();
  const client = renderExam(server.data.attemptId, <>
    <ServiceConnectivity state={lockdown("interrupted")} />
    <ExamRoute backendAttempt candidateId="outage-once" connectivity="interrupted" />
  </>);
  try {
    await screen.findByText("Answers saved");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    server.online = false;
    await userEvent.click(screen.getByRole("radio", { name: server.data.questions[0].options[0].content }));
    await screen.findByText("Offline. Answers are kept on this device.");
    expect(outageRegions()).toHaveLength(1);
    expect(outageRegions()[0]).toHaveTextContent(/interrupted/);
  } finally { client.clear(); }
});
