import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import type { ClipLoader } from "@/api/examAudio";
import { AUTO_AUDIO_DELAY_MS, QuestionAudioControls, questionAudioActions, useQuestionAudio } from "./QuestionAudio";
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
type FakeAudio = { src: string; onended: (() => void) | null };
const clips: FakeAudio[] = [];
beforeEach(() => {
  played.length = 0;
  paused.length = 0;
  clips.length = 0;
  vi.stubGlobal("Audio", class { onended: (() => void) | null = null; onerror: (() => void) | null = null;
    constructor(readonly src: string) { clips.push(this); }
    play() { played.push(this.src); return Promise.resolve(); } pause() { paused.push(this.src); } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); delete (window as { learnable?: unknown }).learnable; });

/** The player's slots as the shared player places them, plus the button above essay and coding questions. */
function Harness({ questionId, loader }: { questionId: string | null; loader?: ClipLoader }) {
  const player = useQuestionAudio(snapshot, questionId, loader);
  const actions = questionAudioActions(player);
  return <>
    <QuestionAudioControls player={player} />
    {questionId ? actions.stem?.(questionId) : null}
    {questionId ? [OPT, OPT_B].map(id => <span key={id}>{actions.option?.(questionId, id)}</span>) : null}
  </>;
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

it("puts a speaker beside the question and each option that has a clip; option speakers are not Tab stops", async () => {
  withScreenReader(false);
  render(<Harness questionId={Q} loader={loader()} />);
  await act(async () => {});
  expect(screen.getByRole("button", { name: examPlayer.listenQuestion })).not.toHaveAttribute("tabindex");
  expect(screen.getByRole("button", { name: examPlayer.listenOption("A") })).toHaveAttribute("tabindex", "-1");
  expect(screen.getByRole("button", { name: examPlayer.listenOption("A") })).toHaveAttribute("aria-keyshortcuts", "Control+1");
  // B has no clip, so no speaker; a choice question has no button above it.
  expect(screen.queryByRole("button", { name: examPlayer.listenOption("B") })).toBeNull();
  expect(screen.queryByRole("group", { name: examPlayer.audioGroup })).toBeNull();
});

it("waits to be asked without a screen reader, then plays a question or an option on request", async () => {
  withScreenReader(false);
  render(<Harness questionId={Q} loader={loader()} />);
  await act(async () => {});
  expect(played).toEqual([]);
  await userEvent.click(screen.getByRole("button", { name: examPlayer.listenOption("A") }));
  await waitFor(() => expect(played).toEqual(["blob:" + OPT]));
  expect(screen.getByRole("button", { name: examPlayer.stopAudio })).toBeInTheDocument();
  await userEvent.keyboard("{Control>}5{/Control}");
  await waitFor(() => expect(played).toEqual(["blob:" + OPT, "blob:question"]));
});

it("Ctrl+number plays that option, and Esc stops it", async () => {
  withScreenReader(false);
  render(<Harness questionId={Q} loader={loader()} />);
  await act(async () => {});
  await userEvent.keyboard("{Control>}1{/Control}");
  await waitFor(() => expect(played).toEqual(["blob:" + OPT]));
  // There is no third option.
  await userEvent.keyboard("{Control>}3{/Control}");
  await userEvent.keyboard("{Escape}");
  expect(paused).toEqual(["blob:" + OPT]);
  expect(played).toEqual(["blob:" + OPT]);
  expect(screen.queryByRole("button", { name: examPlayer.stopAudio })).toBeNull();
});

it("Ctrl+Shift+5 plays the question, then each option with a clip, and a new request ends the run", async () => {
  withScreenReader(false);
  render(<Harness questionId={Q} loader={loader()} />);
  await act(async () => {});
  await userEvent.keyboard("{Control>}{Shift>}5{/Shift}{/Control}");
  await waitFor(() => expect(played).toEqual(["blob:question"]));
  act(() => clips.at(-1)!.onended?.());
  await waitFor(() => expect(played).toEqual(["blob:question", "blob:" + OPT]));
  act(() => clips.at(-1)!.onended?.());
  await act(async () => {});
  // B has no clip: the run ends after A.
  expect(played).toEqual(["blob:question", "blob:" + OPT]);
});

it("shows nothing outside a question", () => {
  render(<Harness questionId={null} loader={loader()} />);
  expect(screen.queryByRole("button")).toBeNull();
});

it("keeps the button above an essay question, which has no speaker beside its text", async () => {
  const question = snapshot.questions[0] as { questionType: string };
  question.questionType = "Essay";
  try {
    withScreenReader(false);
    render(<Harness questionId={Q} loader={loader()} />);
    await userEvent.click(screen.getByRole("button", { name: examPlayer.playQuestionAudio }));
    await waitFor(() => expect(played).toEqual(["blob:question"]));
    expect(screen.queryByRole("button", { name: examPlayer.listenQuestion })).toBeNull();
  } finally { question.questionType = "Single"; }
});

it("still loads clips from main after StrictMode runs its effects twice", async () => {
  const get = vi.fn(async () => ({ ok: true as const, type: "audio/wav", bytes: new Uint8Array([1, 2, 3]) }));
  (window as { learnable?: unknown }).learnable = { examAudio: { screenReaderActive: async () => false, get } };
  // jsdom has no object URLs.
  Object.assign(URL, { createObjectURL: () => "blob:from-main", revokeObjectURL: () => {} });
  render(<StrictMode><Harness questionId={Q} /></StrictMode>);
  await userEvent.click(await screen.findByRole("button", { name: examPlayer.listenQuestion }));
  await waitFor(() => expect(played).toEqual(["blob:from-main"]));
  expect(get).toHaveBeenCalledWith({ attemptId: snapshot.attemptId, questionId: Q });
});

it("plays nothing when an option takes focus, even with a screen reader: listening never goes through choosing", { timeout: 10_000 }, async () => {
  (snapshot.questions[0] as { audio: unknown }).audio = null;
  try {
    withScreenReader(true);
    render(<>
      <Harness questionId={Q} loader={loader()} />
      <button id={`multiple-choice-question-1-option-${OPT}`}>A</button>
    </>);
    await act(async () => {});
    act(() => screen.getByRole("button", { name: "A" }).focus());
    await new Promise(resolve => setTimeout(resolve, AUTO_AUDIO_DELAY_MS + 200));
    expect(played).toEqual([]);
  } finally { (snapshot.questions[0] as { audio: unknown }).audio = link; }
});
