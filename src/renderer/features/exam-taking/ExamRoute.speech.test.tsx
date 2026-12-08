import "fake-indexeddb/auto";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { LockdownState } from "@shared/contracts/lockdown";
import type { SubmissionRequest } from "@shared/domain/attempt";
import { announce } from "@/shared/a11y/announcer";
import { openScheduleAttempt } from "@/api/attempt";
import { serverClock } from "@/lib/time/serverClock";
import { examPlayer } from "@/strings";
import { ExamRoute } from "./ExamRoute";

vi.mock("@/shared/a11y/announcer", async original => ({ ...await original<typeof import("@/shared/a11y/announcer")>(), announce: vi.fn() }));

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string; request: SubmissionRequest }[] };
const cases = __ATTEMPT_PROVIDER_CASES__.cases;
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.mocked(announce).mockClear(); });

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

it("opens the live exam on its contents heading, with the time left and the exam name in the window title", async () => {
  const wire = cases.find(c => c.name === "single-created")!;
  const data = JSON.parse(wire.response).data;
  serverClock.sync(data.serverNow, Date.now(), Date.now());
  vi.stubGlobal("fetch", vi.fn(async () => new Response(wire.response)));
  const attempt = await openScheduleAttempt(data.examScheduleId, { recoverFirst: true });
  const client = renderExam(data.attemptId, <ExamRoute knownAttempt={{ ...attempt, examName: "Biology midterm" }} candidateId="entry-ui" />);
  try {
    await screen.findByText("Answers saved");
    const heading = screen.getByRole("heading", { level: 2, name: "Biology midterm" });
    await waitFor(() => expect(heading).toHaveFocus());
    // The briefing: what is in the exam, then the time left and where the controls are, then how answers work.
    expect(heading).toHaveAccessibleDescription(/^This exam has \d+ questions?.*Time remaining: about \d+ minutes?\. Press F1 for your keyboard shortcuts and hand gestures\. You can flag a question/);
    expect(document.title).toContain("Biology midterm");
  } finally { client.clear(); }
});

it("says the outage itself when no lockdown reports it, and says once that answers are being sent again", async () => {
  const server = outageServer();
  const client = renderExam(server.data.attemptId, <ExamRoute candidateId="outage-back" connectivity="connected" />);
  try {
    await screen.findByText("Answers saved");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    server.online = false;
    await userEvent.click(screen.getByRole("radio", { name: server.data.questions[0].options[0].content }));
    await screen.findByText("Offline. Answers are kept on this device.");
    expect(outageRegions()).toHaveLength(1);
    expect(vi.mocked(announce)).not.toHaveBeenCalledWith(examPlayer.backOnline);
    server.online = true;
    await screen.findByText("Answers saved", undefined, { timeout: 12_000 });
    expect(vi.mocked(announce).mock.calls.filter(([message]) => message === examPlayer.backOnline)).toHaveLength(1);
  } finally { client.clear(); }
}, 30_000);

it("stays quiet about the return when the lockdown banner reported the outage", async () => {
  const server = outageServer();
  const element = (connectivity: LockdownState["connectivity"]) => <ExamRoute candidateId="outage-banner" connectivity={connectivity} />;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (connectivity: LockdownState["connectivity"]) => <QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${server.data.attemptId}`]}><Routes>
    <Route path="/thi/:attemptId" element={element(connectivity)} />
  </Routes></MemoryRouter></QueryClientProvider>;
  const view = render(tree("connected"));
  try {
    await screen.findByText("Answers saved");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    server.online = false;
    await userEvent.click(screen.getByRole("radio", { name: server.data.questions[0].options[0].content }));
    await screen.findByText("Offline. Answers are kept on this device.");
    view.rerender(tree("interrupted"));
    server.online = true;
    view.rerender(tree("connected"));
    await screen.findByText("Answers saved", undefined, { timeout: 12_000 });
    expect(vi.mocked(announce)).not.toHaveBeenCalledWith(examPlayer.backOnline);
  } finally { client.clear(); }
}, 30_000);
