import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { en } from "@/shared/strings/en";
import { a11ySettingsStore } from "../store/a11ySettings";
import { explainMissingVietnameseVoice, speakAndWait, speakNow } from "./readAloud";
import { vietnameseVoiceMissing, voiceFor } from "./voices";

const voice = (name: string, lang: string, extra: Partial<SpeechSynthesisVoice> = {}) =>
  ({ name, lang, default: false, localService: true, voiceURI: name, ...extra }) as SpeechSynthesisVoice;

const DAVID = voice("Microsoft David", "en-US", { default: true });
const ZIRA = voice("Microsoft Zira", "en-US");
const HAZEL = voice("Microsoft Hazel", "en-GB");
const AN = voice("Microsoft An", "vi-VN");

describe("voiceFor", () => {
  it("picks a voice of the language asked for, not the computer's default", () => {
    expect(voiceFor("vi", [DAVID, AN])).toBe(AN);
    expect(voiceFor("en", [AN, DAVID])).toBe(DAVID);
  });

  it("prefers the same region, then the default voice", () => {
    expect(voiceFor("en-GB", [DAVID, ZIRA, HAZEL])).toBe(HAZEL);
    expect(voiceFor("en", [ZIRA, DAVID])).toBe(DAVID);
    expect(voiceFor("vi_VN", [DAVID, AN])).toBe(AN);
  });

  it("is null when the list has loaded with no voice for the language, undefined before it loads", () => {
    expect(voiceFor("vi", [DAVID, ZIRA])).toBeNull();
    expect(voiceFor("vi", [])).toBeUndefined();
    expect(vietnameseVoiceMissing([DAVID])).toBe(true);
    expect(vietnameseVoiceMissing([DAVID, AN])).toBe(false);
    expect(vietnameseVoiceMissing([])).toBe(false);
  });
});

describe("read aloud voices", () => {
  const speak = vi.fn();
  const cancel = vi.fn();
  let voices: SpeechSynthesisVoice[] = [];
  const said = () =>
    speak.mock.calls.map(([u]) => u as { text: string; lang: string; voice: SpeechSynthesisVoice | null });

  beforeEach(() => {
    speak.mockClear();
    cancel.mockClear();
    vi.stubGlobal("speechSynthesis", {
      speak, cancel, pause: vi.fn(), resume: vi.fn(), speaking: false, paused: false, getVoices: () => voices,
    });
    vi.stubGlobal("SpeechSynthesisUtterance", class {
      lang = ""; rate = 1; voice: SpeechSynthesisVoice | null = null;
      constructor(public text: string) {}
    });
    document.documentElement.lang = "vi";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.documentElement.lang = "en";
    a11ySettingsStore.setState({ readAloud: false });
  });

  it("reads Vietnamese with the Vietnamese voice", () => {
    voices = [DAVID, AN];
    speakNow("Đã tắt Đọc to.");
    expect(said()).toMatchObject([{ text: "Đã tắt Đọc to.", lang: "vi", voice: AN }]);
  });

  it("says nothing in Vietnamese without a Vietnamese voice, and does not cut off what is speaking", () => {
    voices = [DAVID];
    speakNow("Đã tắt Đọc to.");
    expect(speak).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
  });

  it("still reads before the voice list has loaded, with the language set", () => {
    voices = [];
    speakNow("Đã tắt Đọc to.");
    expect(said()).toMatchObject([{ lang: "vi", voice: null }]);
  });

  it("lets recorded clips carry on when the step cannot be said", async () => {
    voices = [DAVID];
    await expect(speakAndWait("Câu 1 trên 10").done).resolves.toBe(true);
    expect(speak).not.toHaveBeenCalled();
  });

  it("explains in English why Read aloud went quiet after switching to Tiếng Việt", () => {
    voices = [DAVID];
    a11ySettingsStore.setState({ readAloud: true });
    explainMissingVietnameseVoice("vi");
    expect(said()).toMatchObject([{ text: en.a11ySettings.noViVoice, lang: "en", voice: DAVID }]);
  });

  it("explains nothing when there is a Vietnamese voice, Read aloud is off, or the language is English", () => {
    a11ySettingsStore.setState({ readAloud: true });
    voices = [DAVID, AN];
    explainMissingVietnameseVoice("vi");
    voices = [DAVID];
    explainMissingVietnameseVoice("en");
    a11ySettingsStore.setState({ readAloud: false });
    explainMissingVietnameseVoice("vi");
    expect(speak).not.toHaveBeenCalled();
  });
});
