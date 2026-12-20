import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import type { ClipLoader } from "@/api/examAudio";
import { AUTO_AUDIO_DELAY_MS, QuestionAudioControls, questionAudioActions, useQuestionAudio, type QuestionAudioOptions } from "./QuestionAudio";
import { examPlayer } from "@/strings";
import { questionReadingStore } from "@/features/a11y-profile";
import { onAnnounce } from "@/shared/a11y/announcer";
import { MultipleChoiceQuestion } from "@/shared/ui/patterns/exam/MultipleChoiceQuestion";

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
  questionReadingStore.setState({ readOnOpen: null });
  vi.stubGlobal("Audio", class { onended: (() => void) | null = null; onerror: (() => void) | null = null;
    constructor(readonly src: string) { clips.push(this); }
    play() { played.push(this.src); return Promise.resolve(); } pause() { paused.push(this.src); } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); delete (window as { learnable?: unknown }).learnable; });

/** The player's slots as the shared player places them, plus the button above essay and coding questions. */
function Harness({ questionId, loader, choose, more, paper = snapshot }: {
  questionId: string | null; loader?: ClipLoader; choose?: (optionId: string) => void; more?: QuestionAudioOptions; paper?: AttemptSnapshot;
}) {
  const player = useQuestionAudio(paper, questionId, loader, choose, more);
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

it("reads a choice question through by itself after the pause when a screen reader is running", { timeout: 10_000 }, async () => {
  withScreenReader(true);
  withSpeech();
  render(<Harness questionId={Q} loader={loader()} />);
  await new Promise(resolve => setTimeout(resolve, AUTO_AUDIO_DELAY_MS - 500));
  expect(played).toEqual([]);
  await waitFor(() => expect(played).toEqual([
    "say:" + examPlayer.readingIntro(1, 1, examPlayer.readingKindSingle, 2), "blob:question",
  ]), { timeout: AUTO_AUDIO_DELAY_MS + 1000 });
});

it("reads a choice question through at once without a screen reader when the student turned reading on", async () => {
  withScreenReader(false);
  withSpeech();
  questionReadingStore.setState({ readOnOpen: true });
  render(<Harness questionId={Q} loader={loader()} />);
  await waitFor(() => expect(played).toEqual([
    "say:" + examPlayer.readingIntro(1, 1, examPlayer.readingKindSingle, 2), "blob:question",
  ]), { timeout: 500 });
});

it("plays only the question's recording for a screen-reader user who turned reading off", { timeout: 10_000 }, async () => {
  withScreenReader(true);
  withSpeech();
  questionReadingStore.setState({ readOnOpen: false });
  render(<Harness questionId={Q} loader={loader()} />);
  await waitFor(() => expect(played).toEqual(["blob:question"]), { timeout: AUTO_AUDIO_DELAY_MS + 1000 });
});

it("puts a speaker beside the question and each option that has a clip, each one a Tab stop", async () => {
  withScreenReader(false);
  render(<Harness questionId={Q} loader={loader()} />);
  await act(async () => {});
  expect(screen.getByRole("button", { name: examPlayer.listenQuestion })).not.toHaveAttribute("tabindex");
  expect(screen.getByRole("button", { name: examPlayer.listenOption("A") })).not.toHaveAttribute("tabindex");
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

/**
 * A computer voice that logs what it says into `played` ("say:…") and finishes each line on the next tick, or, with
 * `hold`, only when the returned `finish` is called: a test can act while a line is still being said.
 */
const withSpeech = ({ hold = false } = {}) => {
  vi.stubGlobal("SpeechSynthesisUtterance", class {
    rate = 1; lang = ""; onend: (() => void) | null = null; onerror: (() => void) | null = null;
    constructor(readonly text: string) {}
  });
  const pending: { onend: (() => void) | null }[] = [];
  vi.stubGlobal("speechSynthesis", {
    paused: false, speaking: false, resume() {},
    cancel() { pending.length = 0; },
    speak(u: { text: string; onend: (() => void) | null }) {
      played.push("say:" + u.text);
      pending.push(u);
      if (!hold) setTimeout(() => { if (pending.includes(u)) u.onend?.(); }, 0);
    },
  });
  return { finish: () => act(() => { pending.at(-1)?.onend?.(); }) };
};

it("Ctrl+Shift+5 reads the question through: lead-in, question, \"Option A\" before each option, then the end line", async () => {
  withScreenReader(false);
  withSpeech();
  render(<Harness questionId={Q} loader={loader()} />);
  await act(async () => {});
  await userEvent.keyboard("{Control>}{Shift>}5{/Shift}{/Control}");
  await waitFor(() => expect(played).toEqual([
    "say:" + examPlayer.readingIntro(1, 1, examPlayer.readingKindSingle, 2), "blob:question",
  ]));
  act(() => clips.at(-1)!.onended?.());
  await waitFor(() => expect(played.at(-1)).toBe("blob:" + OPT));
  expect(played.at(-2)).toBe("say:" + examPlayer.readingOption("A"));
  act(() => clips.at(-1)!.onended?.());
  // B has no recording: the computer voice reads its label and text, and the end line follows the end tone.
  await waitFor(() => expect(played.slice(4)).toEqual([
    `say:${examPlayer.readingOption("B")} Stack`, "say:" + examPlayer.readingEnd(1),
  ]), { timeout: 2000 });
});

it("says the question is answered in the lead-in of a read-through", async () => {
  withScreenReader(false);
  withSpeech();
  render(<Harness questionId={Q} loader={loader()} more={{ answered: id => id === Q }} />);
  await act(async () => {});
  await userEvent.keyboard("{Control>}{Shift>}5{/Shift}{/Control}");
  await waitFor(() => expect(played[0]).toBe("say:Question 1 of 1, answered. Multiple choice, choose one, 2 options."));
});

it("says a recording's text when it cannot be loaded, and a new request ends the run", async () => {
  withScreenReader(false);
  withSpeech();
  const failing: ClipLoader = { load: vi.fn(async r => r.optionId ? `blob:${r.optionId}` : null), dispose: vi.fn() };
  render(<Harness questionId={Q} loader={failing} />);
  await act(async () => {});
  await userEvent.keyboard("{Control>}{Shift>}5{/Shift}{/Control}");
  await waitFor(() => expect(played.at(-1)).toBe("blob:" + OPT));
  expect(played).toEqual([
    "say:" + examPlayer.readingIntro(1, 1, examPlayer.readingKindSingle, 2), "say:Q",
    "say:" + examPlayer.readingOption("A"), "blob:" + OPT,
  ]);
  await userEvent.keyboard("{Escape}");
  await new Promise(resolve => setTimeout(resolve, 50));
  expect(played.at(-1)).toBe("blob:" + OPT);
  expect(screen.queryByRole("button", { name: examPlayer.stopAudio })).toBeNull();
});

it("Ctrl+5 and Ctrl+number read the text where there is no recording, instead of saying none is available", async () => {
  withScreenReader(false);
  withSpeech();
  // Neither the question nor option B has a recording.
  const partial: ClipLoader = { load: vi.fn(async r => r.optionId === OPT ? `blob:${OPT}` : null), dispose: vi.fn() };
  render(<Harness questionId={Q} loader={partial} />);
  await act(async () => {});
  await userEvent.keyboard("{Control>}5{/Control}");
  await waitFor(() => expect(played).toEqual([`say:${examPlayer.readingIntro(1, 1, examPlayer.readingKindSingle, 2)} Q`]));
  await userEvent.keyboard("{Control>}2{/Control}");
  await waitFor(() => expect(played.at(-1)).toBe(`say:${examPlayer.readingOption("B")} Stack`));
  expect(document.body.textContent).not.toContain(examPlayer.audioUnavailable);
});

it("Ctrl+Enter chooses the option being read, and the reading goes on", async () => {
  withScreenReader(false);
  const speech = withSpeech({ hold: true });
  const choose = vi.fn();
  render(<Harness questionId={Q} loader={loader()} choose={choose} />);
  await act(async () => {});
  await userEvent.keyboard("{Control>}{Shift>}5{/Shift}{/Control}");
  await waitFor(() => expect(played.at(-1)).toMatch(/^say:Question 1/));
  speech.finish();
  await waitFor(() => expect(played.at(-1)).toBe("blob:question"));
  act(() => clips.at(-1)!.onended?.());
  await waitFor(() => expect(played.at(-1)).toBe("say:" + examPlayer.readingOption("A")));
  speech.finish();
  await waitFor(() => expect(played.at(-1)).toBe("blob:" + OPT));
  const event = new KeyboardEvent("keydown", { key: "Enter", code: "Enter", ctrlKey: true, bubbles: true, cancelable: true });
  act(() => { window.dispatchEvent(event); });
  expect(choose).toHaveBeenCalledWith(OPT);
  expect(event.defaultPrevented).toBe(true);
  expect(paused).toEqual([]);
  // B is read in the computer voice: Ctrl+Enter there chooses B.
  act(() => clips.at(-1)!.onended?.());
  await waitFor(() => expect(played.at(-1)).toBe(`say:${examPlayer.readingOption("B")} Stack`));
  await userEvent.keyboard("{Control>}{Enter}{/Control}");
  expect(choose).toHaveBeenLastCalledWith(OPT_B);
});

it("leaves Ctrl+Enter to the page when no option is being heard", async () => {
  withScreenReader(false);
  const choose = vi.fn();
  render(<Harness questionId={Q} loader={loader()} choose={choose} />);
  await act(async () => {});
  const event = new KeyboardEvent("keydown", { key: "Enter", code: "Enter", ctrlKey: true, bubbles: true, cancelable: true });
  act(() => { window.dispatchEvent(event); });
  expect(choose).not.toHaveBeenCalled();
  expect(event.defaultPrevented).toBe(false);
  // Ctrl+1 plays option A alone: Ctrl+Enter chooses it.
  await userEvent.keyboard("{Control>}1{/Control}");
  await waitFor(() => expect(played).toEqual(["blob:" + OPT]));
  await userEvent.keyboard("{Control>}{Enter}{/Control}");
  expect(choose).toHaveBeenCalledWith(OPT);
});

/** Three questions, given out of order: Ctrl+Right and Ctrl+Left follow their positions. */
const Q2 = "2a0f4c1e-7d3b-4e9a-8c5f-6b1d2e3f4a5b", Q3 = "3b1e5d2f-8e4c-4fab-9d6a-7c2e3f4a5b6c";
const three = { ...snapshot, questions: [
  { ...snapshot.questions[0], attemptQuestionId: Q3, position: 3 },
  snapshot.questions[0],
  { ...snapshot.questions[0], attemptQuestionId: Q2, position: 2 },
] } as AttemptSnapshot;
const ctrlArrow = (code: "ArrowRight" | "ArrowLeft") => {
  const event = new KeyboardEvent("keydown", { key: code, code, ctrlKey: true, bubbles: true, cancelable: true });
  act(() => { window.dispatchEvent(event); });
  return event;
};
const heard = () => {
  const said: string[] = [];
  const stop = onAnnounce(message => said.push(message));
  return { said, stop };
};

it("Ctrl+Right opens the next question and Ctrl+Left the previous one, keeping the arrow from the page", async () => {
  withScreenReader(false);
  const openQuestion = vi.fn();
  render(<Harness paper={three} questionId={Q2} loader={loader()} more={{ openQuestion }} />);
  await act(async () => {});
  expect(ctrlArrow("ArrowRight").defaultPrevented).toBe(true);
  expect(openQuestion).toHaveBeenLastCalledWith(Q3);
  expect(ctrlArrow("ArrowLeft").defaultPrevented).toBe(true);
  expect(openQuestion).toHaveBeenLastCalledWith(Q);
});

it("Ctrl+Right moves to the next question while reading through, instead of skipping an option", async () => {
  withScreenReader(false);
  withSpeech({ hold: true });
  const openQuestion = vi.fn();
  render(<Harness paper={three} questionId={Q} loader={loader()} more={{ openQuestion }} />);
  await act(async () => {});
  await userEvent.keyboard("{Control>}{Shift>}5{/Shift}{/Control}");
  await waitFor(() => expect(played.at(-1)).toMatch(/^say:Question 1/));
  ctrlArrow("ArrowRight");
  expect(openQuestion).toHaveBeenCalledWith(Q2);
  expect(played.filter(item => item.startsWith("say:Option"))).toEqual([]);
});

it("stays on the first and last question and says so", async () => {
  withScreenReader(false);
  const openQuestion = vi.fn();
  const { said, stop } = heard();
  try {
    const { rerender } = render(<Harness paper={three} questionId={Q} loader={loader()} more={{ openQuestion }} />);
    await act(async () => {});
    ctrlArrow("ArrowLeft");
    rerender(<Harness paper={three} questionId={Q3} loader={loader()} more={{ openQuestion }} />);
    await act(async () => {});
    ctrlArrow("ArrowRight");
    expect(openQuestion).not.toHaveBeenCalled();
    expect(said).toEqual(["This is the first question.", "This is the last question."]);
  } finally { stop(); }
});

it("leaves Ctrl+Right and Ctrl+Left to the student's own shortcut that uses them", async () => {
  withScreenReader(false);
  const openQuestion = vi.fn();
  render(<Harness paper={three} questionId={Q2} loader={loader()} more={{ openQuestion, keysTaken: { next: true, previous: false } }} />);
  await act(async () => {});
  expect(ctrlArrow("ArrowRight").defaultPrevented).toBe(false);
  expect(openQuestion).not.toHaveBeenCalled();
  ctrlArrow("ArrowLeft");
  expect(openQuestion).toHaveBeenCalledWith(Q);
});

it("Ctrl+number during a read-through jumps to that option and reads on", async () => {
  withScreenReader(false);
  withSpeech();
  render(<Harness questionId={Q} loader={loader()} />);
  await act(async () => {});
  await userEvent.keyboard("{Control>}{Shift>}5{/Shift}{/Control}");
  await waitFor(() => expect(played.at(-1)).toBe("blob:question"));
  await userEvent.keyboard("{Control>}2{/Control}");
  // B, then the end: the run went on rather than stopping after B.
  await waitFor(() => expect(played.slice(-2)).toEqual([
    `say:${examPlayer.readingOption("B")} Stack`, "say:" + examPlayer.readingEnd(1),
  ]), { timeout: 2000 });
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
  // With "Read questions aloud when opened" off, only the question's recording could start by itself, and it has none.
  questionReadingStore.setState({ readOnOpen: false });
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

it("leaves Ctrl+Right to an essay, where it moves by word", async () => {
  const question = snapshot.questions[0] as { questionType: string };
  question.questionType = "Essay";
  try {
    withScreenReader(false);
    const openQuestion = vi.fn();
    render(<Harness paper={three} questionId={Q} loader={loader()} more={{ openQuestion }} />);
    await act(async () => {});
    expect(ctrlArrow("ArrowRight").defaultPrevented).toBe(false);
    expect(openQuestion).not.toHaveBeenCalled();
  } finally { question.questionType = "Single"; }
});

it("leaves Ctrl+Right to the page, and says nothing, while the screen does not allow moving", async () => {
  withScreenReader(false);
  const openQuestion = vi.fn();
  const { said, stop } = heard();
  try {
    render(<Harness paper={three} questionId={Q3} loader={loader()} more={{ openQuestion, movingBlocked: true }} />);
    await act(async () => {});
    expect(ctrlArrow("ArrowRight").defaultPrevented).toBe(false);
    expect(ctrlArrow("ArrowLeft").defaultPrevented).toBe(false);
    expect(openQuestion).not.toHaveBeenCalled();
    expect(said).toEqual([]);
  } finally { stop(); }
});

it("reaches an option's speaker with Tab right after the options, and plays it without choosing", async () => {
  withScreenReader(false);
  const choose = vi.fn();
  function Question() {
    const actions = questionAudioActions(useQuestionAudio(snapshot, Q, loader()));
    return <MultipleChoiceQuestion questionNumber={1} stem="Q" value={null} onValueChange={choose}
      options={[{ id: OPT, text: "Heap" }, { id: OPT_B, text: "Stack" }]}
      stemAction={actions.stem?.(Q)} optionAction={id => actions.option?.(Q, id)} />;
  }
  render(<Question />);
  await act(async () => {});
  await userEvent.tab();
  expect(screen.getByRole("button", { name: examPlayer.listenQuestion })).toHaveFocus();
  await userEvent.tab();
  expect(screen.getByRole("radio", { name: "Heap" })).toHaveFocus();
  await userEvent.tab();
  expect(screen.getByRole("button", { name: examPlayer.listenOption("A") })).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  await waitFor(() => expect(played).toEqual(["blob:" + OPT]));
  expect(choose).not.toHaveBeenCalled();
});
