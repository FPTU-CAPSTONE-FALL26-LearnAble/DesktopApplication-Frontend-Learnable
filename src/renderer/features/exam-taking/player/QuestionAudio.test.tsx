import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import type { ClipLoader } from "@/api/examAudio";
import { QuestionAudioControls, useQuestionAudio } from "./QuestionAudio";
import { examPlayerStrings } from "../strings";

const Q = "80110a50-ff6f-4a53-8d1c-4d422f2f1fda", OPT = "9fc59a4d-dcf6-46e4-b9fe-6e79e63ce4eb";
const link = { url: "https://bucket.example/q.wav", expiresAt: "2099-01-01T00:00:00Z" };
const snapshot = { attemptId: "e0aa17e1-3481-4956-bdb1-36bfab535e7c", questions: [{
  attemptQuestionId: Q, questionType: "Single", position: 1, content: "Q", maxWords: null, audio: link,
  options: [{ optionId: OPT, position: 1, label: "A", content: "Heap", audio: link }],
}] } as unknown as AttemptSnapshot;

const played: string[] = [];
beforeEach(() => {
  played.length = 0;
  vi.stubGlobal("Audio", class { onended: (() => void) | null = null; onerror: (() => void) | null = null;
    constructor(readonly src: string) {} play() { played.push(this.src); return Promise.resolve(); } pause() {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); delete (window as { learnable?: unknown }).learnable; });

function Harness({ questionId, loader }: { questionId: string | null; loader: ClipLoader }) {
  return <QuestionAudioControls player={useQuestionAudio(snapshot, questionId, loader)} />;
}
const loader = (): ClipLoader => ({ load: vi.fn(async r => `blob:${r.optionId ?? "question"}`), dispose: vi.fn() });
const withScreenReader = (active: boolean) => {
  (window as { learnable?: unknown }).learnable = { examAudio: { screenReaderActive: async () => active, get: vi.fn() } };
};

it("plays the question's audio by itself when a screen reader is running", async () => {
  withScreenReader(true);
  render(<Harness questionId={Q} loader={loader()} />);
  await waitFor(() => expect(played).toEqual(["blob:question"]));
});

it("waits to be asked without a screen reader, then plays a question or an option on request", async () => {
  withScreenReader(false);
  render(<Harness questionId={Q} loader={loader()} />);
  await act(async () => {});
  expect(played).toEqual([]);
  await userEvent.click(screen.getByRole("button", { name: examPlayerStrings.playOptionAudio("A") }));
  await waitFor(() => expect(played).toEqual(["blob:" + OPT]));
  await userEvent.keyboard("{Control>}5{/Control}");
  await waitFor(() => expect(played).toEqual(["blob:" + OPT, "blob:question"]));
});

it("shows nothing outside a question", () => {
  render(<Harness questionId={null} loader={loader()} />);
  expect(screen.queryByRole("group")).toBeNull();
});
