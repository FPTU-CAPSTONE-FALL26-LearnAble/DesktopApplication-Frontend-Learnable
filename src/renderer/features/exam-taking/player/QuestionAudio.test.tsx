import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import type { ClipLoader } from "@/api/examAudio";
import { AUTO_AUDIO_DELAY_MS, QuestionAudioControls, useQuestionAudio } from "./QuestionAudio";
import { examPlayer } from "@/strings";

const Q = "80110a50-ff6f-4a53-8d1c-4d422f2f1fda", OPT = "9fc59a4d-dcf6-46e4-b9fe-6e79e63ce4eb", OPT_B = "5d1c7a0e-2b3f-4c8d-9e6a-1f2b3c4d5e6f";
const link = { url: "https://bucket.example/q.wav", expiresAt: "2099-01-01T00:00:00Z" };
const snapshot = { attemptId: "e0aa17e1-3481-4956-bdb1-36bfab535e7c", questions: [{
  attemptQuestionId: Q, questionType: "Single", position: 1, content: "Q", maxWords: null, audio: link,
  options: [{ optionId: OPT, position: 1, label: "A", content: "Heap", audio: link },
    { optionId: OPT_B, position: 2, label: "B", content: "Stack", audio: null }],
}] } as unknown as AttemptSnapshot;

const played: string[] = [];
const paused: string[] = [];
beforeEach(() => {
  played.length = 0;
  paused.length = 0;
  vi.stubGlobal("Audio", class { onended: (() => void) | null = null; onerror: (() => void) | null = null;
    constructor(readonly src: string) {} play() { played.push(this.src); return Promise.resolve(); } pause() { paused.push(this.src); } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); delete (window as { learnable?: unknown }).learnable; });

function Harness({ questionId, loader }: { questionId: string | null; loader?: ClipLoader }) {
  return <QuestionAudioControls player={useQuestionAudio(snapshot, questionId, loader)} />;
}
const loader = (): ClipLoader => ({ load: vi.fn(async r => `blob:${r.optionId ?? "question"}`), dispose: vi.fn() });
const withScreenReader = (active: boolean) => {
  (window as { learnable?: unknown }).learnable = { examAudio: { screenReaderActive: async () => active, get: vi.fn() } };
};

it("plays the question's audio by itself after the pause when a screen reader is running", { timeout: 10_000 }, async () => {
  withScreenReader(true);
  render(<Harness questionId={Q} loader={loader()} />);
  await new Promise(resolve => setTimeout(resolve, AUTO_AUDIO_DELAY_MS - 500));
  expect(played).toEqual([]);
  await waitFor(() => expect(played).toEqual(["blob:question"]), { timeout: AUTO_AUDIO_DELAY_MS + 1000 });
});

it("waits to be asked without a screen reader, then plays a question or an option on request", async () => {
  withScreenReader(false);
  render(<Harness questionId={Q} loader={loader()} />);
  await act(async () => {});
  expect(played).toEqual([]);
  await userEvent.click(screen.getByRole("button", { name: examPlayer.playOptionAudio("A") }));
  await waitFor(() => expect(played).toEqual(["blob:" + OPT]));
  await userEvent.keyboard("{Control>}5{/Control}");
  await waitFor(() => expect(played).toEqual(["blob:" + OPT, "blob:question"]));
});

it("shows nothing outside a question", () => {
  render(<Harness questionId={null} loader={loader()} />);
  expect(screen.queryByRole("group")).toBeNull();
});

it("still loads clips from main after StrictMode runs its effects twice", async () => {
  const get = vi.fn(async () => ({ ok: true as const, type: "audio/wav", bytes: new Uint8Array([1, 2, 3]) }));
  (window as { learnable?: unknown }).learnable = { examAudio: { screenReaderActive: async () => false, get } };
  // jsdom has no object URLs.
  Object.assign(URL, { createObjectURL: () => "blob:from-main", revokeObjectURL: () => {} });
  render(<StrictMode><Harness questionId={Q} /></StrictMode>);
  await userEvent.click(await screen.findByRole("button", { name: examPlayer.playQuestionAudio }));
  await waitFor(() => expect(played).toEqual(["blob:from-main"]));
  expect(get).toHaveBeenCalledWith({ attemptId: snapshot.attemptId, questionId: Q });
});

/** The player's options as the shared player renders them: focusable, ids `multiple-choice-question-<n>-option-<id>`. */
function WithOptions({ loader }: { loader: ClipLoader }) {
  return <>
    <Harness questionId={Q} loader={loader} />
    <button id={`multiple-choice-question-1-option-${OPT}`}>A</button>
    <button id={`multiple-choice-question-1-option-${OPT_B}`}>B</button>
  </>;
}
const noQuestionAudio = () => { (snapshot.questions[0] as { audio: unknown }).audio = null; };
const restoreQuestionAudio = () => { (snapshot.questions[0] as { audio: unknown }).audio = link; };

it("with a screen reader, plays an option's clip after a pause when it takes focus, and stops it on moving on", { timeout: 15_000 }, async () => {
  noQuestionAudio();
  try {
    withScreenReader(true);
    render(<WithOptions loader={loader()} />);
    await act(async () => {});
    act(() => screen.getByRole("button", { name: "A" }).focus());
    await new Promise(resolve => setTimeout(resolve, AUTO_AUDIO_DELAY_MS - 500));
    expect(played).toEqual([]);
    await waitFor(() => expect(played).toEqual(["blob:" + OPT]), { timeout: AUTO_AUDIO_DELAY_MS + 1000 });
    // B has no clip: moving to it stops A's and plays nothing.
    act(() => screen.getByRole("button", { name: "B" }).focus());
    expect(paused).toEqual(["blob:" + OPT]);
    await new Promise(resolve => setTimeout(resolve, AUTO_AUDIO_DELAY_MS + 200));
    expect(played).toEqual(["blob:" + OPT]);
  } finally { restoreQuestionAudio(); }
});

it("plays nothing on focus without a screen reader", { timeout: 10_000 }, async () => {
  withScreenReader(false);
  render(<WithOptions loader={loader()} />);
  await act(async () => {});
  act(() => screen.getByRole("button", { name: "A" }).focus());
  await new Promise(resolve => setTimeout(resolve, AUTO_AUDIO_DELAY_MS + 200));
  expect(played).toEqual([]);
});

it("an option taking focus before the question's pause ends plays the option instead", { timeout: 10_000 }, async () => {
  withScreenReader(true);
  render(<WithOptions loader={loader()} />);
  await act(async () => {});
  act(() => screen.getByRole("button", { name: "A" }).focus());
  await waitFor(() => expect(played).toEqual(["blob:" + OPT]), { timeout: AUTO_AUDIO_DELAY_MS + 1000 });
  await new Promise(resolve => setTimeout(resolve, 500));
  expect(played).toEqual(["blob:" + OPT]);
});
