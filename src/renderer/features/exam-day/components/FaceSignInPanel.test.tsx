import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiFailure } from "@/api/client";
import { FACE_NO_MATCH, FACE_RATE_LIMITED } from "@shared/contracts/auth";

const calls = vi.hoisted(() => ({
  announce: vi.fn(),
  matchFace: vi.fn(),
  confirmFace: vi.fn(),
  release: vi.fn(),
}));
vi.mock("@/shared/a11y/announcer", () => ({ announce: calls.announce }));
vi.mock("@/lib/audio/cues", () => ({ cues: { play: vi.fn() } }));
vi.mock("@/api/auth", async (original) => ({
  ...(await original<typeof import("@/api/auth")>()),
  matchFace: calls.matchFace,
  confirmFace: calls.confirmFace,
}));
vi.mock("@/lib/vision/faceCapture", () => ({
  listFaceCameras: async () => [{ deviceId: "a", label: "Camera" }],
  captureFaceFrames: async () => ({ kind: "captured", frames: [new Blob(["x"])], release: calls.release }),
}));

import { FaceSignInPanel } from "./FaceSignInPanel";

const busy = () => new ApiFailure({ kind: "server", status: 429, code: FACE_RATE_LIMITED });
const noMatch = () => new ApiFailure({ kind: "unauthorized", status: 401, code: FACE_NO_MATCH });
const match = (expiresAt = new Date(Date.now() + 60_000).toISOString()) => ({
  ticket: "T".repeat(64),
  expiresAt,
  displayName: "Nguyen Van A",
  universityName: "FPT University",
});
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const usePassword = vi.fn();

async function start() {
  render(<FaceSignInPanel onUsePassword={usePassword} onSignedIn={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Sign in with face" }));
  await advance(0);
}
const busyAnnouncements = () =>
  calls.announce.mock.calls.filter(([text]) => text === "The server is busy. Please wait.").length;

beforeEach(() => {
  vi.useFakeTimers();
  calls.matchFace.mockReset();
  calls.confirmFace.mockReset();
  calls.announce.mockReset();
  calls.release.mockReset();
  usePassword.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const preview = () => document.querySelector("video");

it("keeps the camera on while the server checks, and turns it off once it answers", async () => {
  let answer!: (value: ReturnType<typeof match>) => void;
  calls.matchFace.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  await start();
  expect(screen.getByText("Checking your face.")).toBeTruthy();
  expect(preview()?.classList.contains("hidden")).toBe(false);
  expect(calls.release).not.toHaveBeenCalled();
  answer(match());
  await advance(0);
  expect(calls.release).toHaveBeenCalledTimes(1);
  expect(preview()).toBeNull();
});

it("turns the camera off when the server refuses", async () => {
  calls.matchFace.mockRejectedValue(noMatch());
  await start();
  expect(calls.release).toHaveBeenCalledTimes(1);
});

const announced = () => calls.announce.mock.calls.map(([text]) => text);

it("says it is checking when the server takes a moment", async () => {
  calls.matchFace.mockReturnValue(new Promise(() => {}));
  await start();
  await advance(500);
  expect(announced()).toContain("Checking your face.");
});

it.each([["refuses", noMatch], ["is busy", busy]])("does not say it is checking after a server that %s at once", async (_, refusal) => {
  calls.matchFace.mockRejectedValue(refusal());
  await start();
  await advance(2_000);
  expect(announced()).not.toContain("Checking your face.");
});

it("empties the last refusal before a new try, so the same refusal is spoken again", async () => {
  calls.matchFace.mockRejectedValue(noMatch());
  await start();
  calls.announce.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await advance(0);
  const urgent = calls.announce.mock.calls.filter(([, options]) => options?.assertive).map(([text]) => text);
  expect(urgent).toEqual(["", "We couldn't recognise you. Try again, or use your password."]);
});

it("does not say it is checking after the student cancels", async () => {
  calls.matchFace.mockReturnValue(new Promise(() => {}));
  await start();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  await advance(2_000);
  expect(announced()).not.toContain("Checking your face.");
});

it("asks with the student code when the server sends one", async () => {
  calls.matchFace.mockResolvedValue({ ...match(), userCode: "se190001" });
  await start();
  const question = screen.getByRole("heading", { name: "Are you Nguyen Van A, student code se190001, from FPT University?" });
  expect(document.activeElement).toBe(question);
});

it("waits for a busy server, says so once, and then asks the student to confirm", async () => {
  calls.matchFace.mockRejectedValueOnce(busy()).mockRejectedValueOnce(busy()).mockResolvedValue(match());
  await start();
  expect(screen.getByText("The server is busy. Please wait.")).toBeTruthy();
  await advance(5_000);
  expect(screen.getByRole("heading", { name: "Are you Nguyen Van A, from FPT University?" })).toBeTruthy();
  expect(calls.matchFace).toHaveBeenCalledTimes(3);
  expect(busyAnnouncements()).toBe(1);
  expect(usePassword).not.toHaveBeenCalled();
});

it("gives up on a server that stays busy, repeats the wait message, and still offers another try", async () => {
  calls.matchFace.mockRejectedValue(busy());
  for (let round = 0; round < 4; round += 1) {
    if (round === 0) await start();
    else {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      await advance(0);
    }
    await advance(40_000);
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  }
  expect(busyAnnouncements()).toBeGreaterThan(4);
  expect(usePassword).not.toHaveBeenCalled();
});

it("stops sending when the student cancels the wait", async () => {
  calls.matchFace.mockRejectedValue(busy());
  await start();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  const sent = calls.matchFace.mock.calls.length;
  await advance(40_000);
  expect(calls.matchFace).toHaveBeenCalledTimes(sent);
  expect(screen.getByRole("button", { name: "Sign in with face" })).toBeTruthy();
});

it("does not repeat a request the server answered", async () => {
  calls.matchFace.mockRejectedValue(noMatch());
  await start();
  await advance(5_000);
  expect(calls.matchFace).toHaveBeenCalledTimes(1);
});

it("sends the same ticket again when the server is busy at confirmation", async () => {
  calls.matchFace.mockResolvedValue(match());
  calls.confirmFace.mockRejectedValueOnce(busy()).mockRejectedValue(noMatch());
  await start();
  fireEvent.click(screen.getByRole("button", { name: "Yes, sign me in" }));
  await advance(5_000);
  expect(calls.confirmFace.mock.calls.map(([ticket]) => ticket)).toEqual(["T".repeat(64), "T".repeat(64)]);
});

it.each([
  ["an hour ahead", -3_600_000],
  ["an hour behind", 3_600_000],
])("gives the full time to confirm when this computer's clock is %s", async (_clock, skewMs) => {
  calls.matchFace.mockResolvedValue(match(new Date(Date.now() + 60_000 + skewMs).toISOString()));
  await start();
  await advance(54_000);
  expect(screen.getByRole("button", { name: "Yes, sign me in" })).toBeTruthy();
  await advance(2_000);
  expect(screen.getByText(/That took too long/)).toBeTruthy();
});
