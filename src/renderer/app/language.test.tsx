import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { Providers } from "@/app/providers";
import { onAnnounce } from "@/shared/a11y/announcer";
import { setLocale } from "@/shared/strings/catalog";
import { cues } from "@/lib/audio/cues";
import { LanguageSwitch } from "@/lib/i18n/LanguageSwitch";
import { localeStore } from "@/lib/i18n/localeStore";
import { language, strings } from "@/strings";

// Whether the exam is under way, as the exam-day feature reports it; which steps count is tested there.
const exam = vi.hoisted(() => ({ listeners: new Set<(underway: boolean) => void>() }));
vi.mock("@/features/exam-day", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/exam-day")>()),
  watchExamUnderway: (listener: (underway: boolean) => void) => {
    exam.listeners.add(listener);
    listener(false);
    return () => { exam.listeners.delete(listener); };
  },
}));

/** Stands for any screen: shows a line of copy and counts how often it was rendered from scratch. */
let mounts = 0;
function Screen() {
  return <h1 ref={(node) => { if (node && !node.dataset.counted) { node.dataset.counted = "yes"; mounts += 1; } }}>{strings.home.title}</h1>;
}

// StrictMode as in main.tsx: it mounts everything twice in development, which the focus hand-back must survive.
const renderApp = () => render(
  <StrictMode><Providers><MemoryRouter><main id="main"><Screen /><LanguageSwitch /></main></MemoryRouter></Providers></StrictMode>,
);

const examUnderway = (underway: boolean) => act(() => { for (const listener of exam.listeners) listener(underway); });

let said: string[] = [];
let stopListening = () => {};
beforeEach(() => {
  mounts = 0;
  said = [];
  stopListening = onAnnounce((message) => said.push(message));
  vi.spyOn(cues, "play").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  stopListening();
  vi.restoreAllMocks();
  localeStore.setState({ locale: "en", locked: false });
  localStorage.clear();
  setLocale("en");
});

describe("choosing the language", () => {
  it("renders every screen again in the chosen language, sets the page language and says so", async () => {
    const user = userEvent.setup();
    renderApp();
    expect(screen.getByRole("heading")).toHaveTextContent("Main menu");
    expect(screen.getByRole("button", { name: "English" })).toHaveAttribute("aria-pressed", "true");
    // Only each name is marked with its own language: the button's role and state are read in the page's.
    const vietnamese = screen.getByRole("button", { name: "Tiếng Việt" });
    expect(vietnamese).not.toHaveAttribute("lang");
    expect(vietnamese.querySelector('[lang="vi"]')).toHaveTextContent("Tiếng Việt");

    await user.click(screen.getByRole("button", { name: "Tiếng Việt" }));

    expect(screen.getByRole("heading")).toHaveTextContent("Menu chính");
    expect(mounts).toBe(2);
    expect(document.documentElement.lang).toBe("vi");
    expect(screen.getByRole("group", { name: "Ngôn ngữ" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tiếng Việt" })).toHaveAttribute("aria-pressed", "true");
    expect(said).toContain("Ngôn ngữ: Tiếng Việt");
    // One skip link, in the new language: the old one is gone.
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(["Bỏ qua, đến nội dung chính"]);
  });

  it("gives focus back to the switch after the new screen opens", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: "Tiếng Việt" }));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(screen.getByRole("button", { name: "Tiếng Việt" })).toHaveFocus();
  });

  it("switches with Alt+L from anywhere", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.keyboard("{Alt>}l{/Alt}");
    expect(screen.getByRole("heading")).toHaveTextContent("Menu chính");
    await user.keyboard("{Alt>}l{/Alt}");
    expect(screen.getByRole("heading")).toHaveTextContent("Main menu");
    expect(said).toContain("Language: English");
  });

  it("opens in the language chosen last time", () => {
    localeStore.setState({ locale: "vi" });
    renderApp();
    expect(screen.getByRole("heading")).toHaveTextContent("Menu chính");
    expect(said).toEqual([]);
  });
});

describe("during the exam", () => {
  it("keeps the language, without rendering anything again", async () => {
    const user = userEvent.setup();
    renderApp();
    examUnderway(true);

    await user.keyboard("{Alt>}l{/Alt}");
    await user.click(screen.getByRole("button", { name: "Tiếng Việt" }));

    expect(screen.getByRole("heading")).toHaveTextContent("Main menu");
    expect(mounts).toBe(1);
    expect(said).toEqual([language.locked, language.locked]);
    expect(screen.getByRole("button", { name: "Tiếng Việt" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("group", { name: "Language" })).toHaveAccessibleDescription(language.locked);
  });

  it("can change it again once the exam ends", async () => {
    const user = userEvent.setup();
    renderApp();
    examUnderway(true);
    examUnderway(false);
    await user.keyboard("{Alt>}l{/Alt}");
    expect(screen.getByRole("heading")).toHaveTextContent("Menu chính");
  });
});
