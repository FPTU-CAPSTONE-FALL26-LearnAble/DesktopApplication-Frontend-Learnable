import { afterEach, describe, expect, it } from "vitest";
import { createAttemptStorage, emptyAttempt, type AttemptRecord } from "./attemptStorage";

afterEach(() => localStorage.clear());

describe("demo attempt isolation", () => {
  it.each<AttemptRecord["submission"]>([
    { status: "pending", intentId: "old-intent", expired: false, postStarted: true },
    { status: "submitted", receipt: { submittedAt: "2026-11-03T03:00:00.000Z" } },
  ])("retains old $status work while the English demo saves and restores its own attempt", (submission) => {
    const oldAttempt = createAttemptStorage("sv-001", "phien-thi-demo");
    const record: AttemptRecord = {
      version: 1, flags: ["q1", "q60"],
      navigation: { questionId: "q60", view: "review", filter: "flagged" }, submission,
    };
    oldAttempt.write(record);
    const attempt = createAttemptStorage("sv-001", "phien-thi-demo-en-v1");
    expect(attempt.read()).toEqual(emptyAttempt());
    const newRecord: AttemptRecord = {
      ...emptyAttempt(), flags: ["q2"], navigation: { questionId: "q1", view: "question", filter: "all" },
    };
    attempt.write(newRecord);
    expect(createAttemptStorage("sv-001", "phien-thi-demo-en-v1").read()).toEqual(newRecord);
    expect(oldAttempt.read()).toEqual(record);
  });
});
