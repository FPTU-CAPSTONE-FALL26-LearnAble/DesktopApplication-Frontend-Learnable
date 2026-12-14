import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/shared/strings/catalog";
import { vi as copy } from "@/shared/strings/vi";
import { accessibilityPanel } from "@/strings";
import { A11ySettingsButton } from "./A11ySettingsButton";

const voices = (...langs: string[]) =>
  langs.map((lang) => ({ name: lang, lang, default: false, localService: true, voiceURI: lang }));

function stubVoices(list: ReturnType<typeof voices>) {
  vi.stubGlobal("speechSynthesis", {
    speak: vi.fn(), cancel: vi.fn(), pause: vi.fn(), resume: vi.fn(), speaking: false, paused: false,
    getVoices: () => list, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  });
}

async function openPanel() {
  render(<A11ySettingsButton />);
  await userEvent.click(screen.getByRole("button", { name: accessibilityPanel.open }));
  return screen.getByRole("switch", { name: accessibilityPanel.readAloud });
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); setLocale("en"); });

describe("Read aloud without a Vietnamese voice", () => {
  it("says so under Read aloud in Tiếng Việt, and the switch reads it out", async () => {
    setLocale("vi");
    stubVoices(voices("en-US"));
    const toggle = await openPanel();
    const notice = screen.getByText(copy.a11ySettings.noViVoice);
    expect(toggle.getAttribute("aria-describedby")).toContain(notice.id);
  });

  it("says nothing when a Vietnamese voice is installed, or in English", async () => {
    setLocale("vi");
    stubVoices(voices("en-US", "vi-VN"));
    await openPanel();
    expect(screen.queryByText(copy.a11ySettings.noViVoice)).toBeNull();
    cleanup();

    setLocale("en");
    stubVoices(voices("en-US"));
    await openPanel();
    expect(screen.queryByText(copy.a11ySettings.noViVoice)).toBeNull();
  });
});
