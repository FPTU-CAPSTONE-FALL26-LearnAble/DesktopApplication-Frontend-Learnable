import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { expectNoAxeViolations } from "@/shared/ui/testing/expectNoAxeViolations";
import { testDayStore } from "../store/testDayStore";
import { initialContext, type Step } from "../machine/types";
import { TEST_DAY_PATHS } from "../guard";
import { testDay } from "@/strings";

vi.mock("../runtime", () => ({ testDayController: { retryLoad: vi.fn() } }));
vi.mock("@/shared/a11y/announcer", () => ({ announce: vi.fn() }));

const { WelcomeRoute, STUDENT_WEBSITE_SIGN_IN_URL } = await import("./WelcomeRoute");
const t = testDay.welcome;

function renderAt(step: Step) {
  testDayStore.setState({ state: { step, context: { ...initialContext } } });
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<WelcomeRoute />} />
        <Route path={TEST_DAY_PATHS.signIn} element={<h1>Sign-in screen</h1>} />
        <Route path={TEST_DAY_PATHS.confirmExam} element={<h1>Confirm screen</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(cleanup);

describe("WelcomeRoute", () => {
  it("offers the website sign-in in the system browser and the exam sign-in in the app", async () => {
    const { container } = renderAt("signIn");

    expect(screen.getByRole("heading", { level: 1, name: t.title })).toBeTruthy();
    const website = screen.getByRole("link", { name: t.website.title });
    expect(website.getAttribute("href")).toBe(STUDENT_WEBSITE_SIGN_IN_URL);
    expect(website.getAttribute("target")).toBe("_blank");
    expect(website.getAttribute("aria-describedby")).toContain("welcome-website-browser");
    expect(screen.getByRole("link", { name: t.exam.title })).toBeTruthy();
    await expectNoAxeViolations(container);
  });

  it("continues to the exam sign-in", async () => {
    renderAt("signIn");
    await userEvent.click(screen.getByRole("link", { name: t.exam.title }));
    expect(screen.getByRole("heading", { name: "Sign-in screen" })).toBeTruthy();
  });

  it("skips the choice when a restored sign-in is already past TD-01", () => {
    renderAt("confirmExam");
    expect(screen.getByRole("heading", { name: "Confirm screen" })).toBeTruthy();
  });
});
