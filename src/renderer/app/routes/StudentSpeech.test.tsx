import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { Providers } from "@/app/providers";
import { signOutAll } from "@/features/exam-day";
import { ExamRoute } from "@/features/exam-taking";
import { vi as copy } from "@/shared/strings/vi";

const announce = vi.hoisted(() => vi.fn());
vi.mock("@/shared/a11y/announcer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/a11y/announcer")>()), announce,
}));
afterEach(() => { cleanup(); delete window.learnable; vi.unstubAllGlobals(); });

it("presents failed secure sign-out through one accessible toast", async () => {
  window.learnable = {
    readToken: async () => "token", writeToken: async () => {}, renewToken: async () => ({ kind: "refused" as const }),
    clearToken: async () => { throw new Error("Secure storage unavailable"); },
  } as unknown as NonNullable<Window["learnable"]>;
  render(<Providers><MemoryRouter><button onClick={() => void signOutAll()}>Log out</button></MemoryRouter></Providers>);
  await userEvent.click(screen.getByRole("button", { name: "Log out" }));
  expect(await screen.findByText("Unable to clear secure sign-in storage. Please try signing out again.")).toBeVisible();
  expect(announce).not.toHaveBeenCalled();
});

it("presents a query failure through the screen alert without an extra error toast", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
  render(<Providers><MemoryRouter initialEntries={["/thi/failed"]}><Routes>
    <Route path="/thi/:attemptId" element={<ExamRoute candidateId="candidate" />} />
  </Routes></MemoryRouter></Providers>);
  expect(await screen.findByRole("alert", {}, { timeout: 10000 })).toHaveTextContent("Unable to load a valid exam attempt.");
  expect(screen.queryByText(copy.common.error)).not.toBeInTheDocument();
}, 12000);
