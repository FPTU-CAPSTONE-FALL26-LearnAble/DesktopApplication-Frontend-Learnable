import "fake-indexeddb/auto";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { ExamRoute } from "./ExamRoute";

/**
 * The exam window over recorded exam-service responses (the attempt, the save and the empty refusal of an expired
 * access token), with main's sign-in session behind the bridge. Main's renewal itself is covered through its fetch port.
 */
declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string }[] };
declare const __AUTH_PROVIDER_CASES__: { failures: { name: string; status: number; response: string }[] };
const attempt = (name: string) => __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === name)!;
const expired = __AUTH_PROVIDER_CASES__.failures.find(c => c.name === "expired-me")!;
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("saves an answer made after the access token expired, without the student seeing an error", async () => {
  const created = attempt("single-created"), save = attempt("single-save");
  const data = JSON.parse(created.response).data;
  const ack = JSON.parse(save.response).data;
  vi.spyOn(crypto, "randomUUID").mockReturnValue(ack.operationId);

  // The exam service accepts only the access token it issued last; it expires the first one while the student reads.
  let accepted = "access-1";
  const sent: string[] = [];
  const network = vi.fn<typeof fetch>(async (url, init) => {
    const path = String(url).replace(/^.*\/api\/v1/, "");
    const authorization = new Headers(init?.headers).get("Authorization");
    sent.push(`${init?.method ?? "GET"} ${path} ${authorization ?? ""}`.trim());
    if (authorization !== `Bearer ${accepted}`) return new Response(expired.response || null, { status: expired.status });
    return new Response(init?.method === "PUT" ? save.response : created.response);
  });
  vi.stubGlobal("fetch", network);

  // Main's side of the bridge: it holds the session and renews on request, handing back only an access token.
  let current = "access-1";
  const renewToken = vi.fn(async (refused: string) => { if (refused === current) { current = accepted = "access-2"; } return { kind: "renewed", accessToken: current }; });
  vi.stubGlobal("learnable", { readToken: async () => current, writeToken: vi.fn(), renewToken, clearToken: vi.fn() });

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:attemptId" element={<ExamRoute backendAttempt candidateId="student" />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    await screen.findByText("Answers saved");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));

    const selectedId = JSON.parse(attempt("single-resumed").response).data.answers[0].answer.selectedOptionIds[0];
    const option = data.questions[0].options.find((o: { optionId: string }) => o.optionId === selectedId);
    // The exam service, with zero clock tolerance, now refuses access-1 although this computer thinks it is fresh.
    accepted = "only-a-renewed-token";
    await userEvent.click(screen.getByRole("radio", { name: option.content }));

    expect(await screen.findByText("Answers saved")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    const saves = sent.filter(s => s.startsWith("PUT "));
    expect(saves.at(-1)).toMatch(/Bearer access-2$/);
    expect(renewToken.mock.calls).toEqual([["access-1"]]);
  } finally { client.clear(); }
});

it("keeps answering through an outage across the token expiry and delivers the retained answers after recovery, never asking to sign in", async () => {
  const created = attempt("single-created"), save = attempt("single-save");
  const data = JSON.parse(created.response).data;
  const question = data.questions[0];
  const [first, second] = question.options;

  // The exam service accepts only its latest access token and acknowledges whatever operation it was sent.
  let accepted = "access-1";
  const delivered: { bearer: string; option: string; revision: number }[] = [];
  vi.stubGlobal("fetch", vi.fn<typeof fetch>(async (_url, init) => {
    const authorization = new Headers(init?.headers).get("Authorization");
    if (authorization !== `Bearer ${accepted}`) return new Response(expired.response || null, { status: expired.status });
    if (init?.method !== "PUT") return new Response(created.response);
    const sent = JSON.parse(String(init.body));
    delivered.push({ bearer: authorization, option: sent.answer.selectedOptionIds[0], revision: sent.revision });
    const ack = JSON.parse(save.response);
    ack.data = { ...ack.data, operationId: sent.operationId, acceptedRevision: sent.revision };
    return new Response(JSON.stringify(ack));
  }));

  // Main's side: while the exam service cannot be reached, renewal reports unreachable and the session is kept.
  let reachable = false, current = "access-1";
  const renewToken = vi.fn(async () => {
    if (!reachable) return { kind: "unreachable" };
    current = accepted = "access-2";
    return { kind: "renewed", accessToken: current };
  });
  const clearToken = vi.fn();
  vi.stubGlobal("learnable", { readToken: async () => current, writeToken: vi.fn(), renewToken, clearToken });

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:attemptId" element={<ExamRoute backendAttempt candidateId="student" />} />
      <Route path="*" element={<p>Sign-in screen</p>} />
    </Routes></MemoryRouter></QueryClientProvider>);
    await screen.findByText("Answers saved");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));

    // The access token expires while the exam service is out of reach.
    accepted = "only-a-renewed-token";
    await userEvent.click(screen.getByRole("radio", { name: first.content }));
    await vi.waitFor(() => expect(renewToken).toHaveBeenCalled());
    // The student keeps answering: a changed mind during the outage is taken and kept on this device.
    await userEvent.click(screen.getByRole("radio", { name: second.content }));
    expect(screen.getByRole("radio", { name: second.content })).toBeChecked();
    // Renewal is retried by itself while the outage lasts.
    await vi.waitFor(() => expect(renewToken.mock.calls.length).toBeGreaterThan(2), { timeout: 4000 });
    expect(delivered).toEqual([]);

    reachable = true;
    expect(await screen.findByText("Answers saved", undefined, { timeout: 15_000 })).toBeInTheDocument();
    expect(delivered).toEqual([
      { bearer: "Bearer access-2", option: first.optionId, revision: 1 },
      { bearer: "Bearer access-2", option: second.optionId, revision: 2 },
    ]);
    expect(screen.getByRole("radio", { name: second.content })).toBeChecked();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText("Sign-in screen")).not.toBeInTheDocument();
    expect(screen.queryByText(/sign in again/i)).not.toBeInTheDocument();
    expect(clearToken).not.toHaveBeenCalled();
    // The deadline stays the one the attempt was read with.
    expect(document.querySelector(`time[datetime="${data.deadlineAt}"]`)).toBeInTheDocument();
  } finally { client.clear(); }
}, 30_000);
