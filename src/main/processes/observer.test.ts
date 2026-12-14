import { expect, it } from "vitest";
import { createProcessObserver, type ProcessMatch } from "./observer";

const source = (running: ProcessMatch[]) => ({
  open: async () => ({ scan: async () => running, close: () => {} }),
});
const policy = { forbiddenApplications: ["game.exe", "chat.exe"], approvedAssistiveTools: [] };

it("names the forbidden applications it found, so the screen can word the line in the student's language", async () => {
  const observer = createProcessObserver(source([
    { name: "game.exe", identity: "verified" },
    { name: "other.exe", identity: "verified" },
  ]));
  const { observation } = await observer.assess(policy);
  expect(observation).toMatchObject({ status: "fail", forbidden: true, applications: ["game.exe"] });
});

it("names none when nothing forbidden runs", async () => {
  const { observation } = await createProcessObserver(source([])).assess(policy);
  expect(observation.status).toBe("pass");
  expect(observation.applications).toBeUndefined();
});
