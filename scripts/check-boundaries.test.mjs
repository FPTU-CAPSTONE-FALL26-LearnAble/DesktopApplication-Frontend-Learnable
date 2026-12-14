import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSizes, checkSources } from "./check-boundaries.mjs";

const check = (entries) => checkSources(new Map(Object.entries(entries)));
test("rejects aliased and relative upward dependencies, including type imports", () => {
  const errors = check({
    "src/renderer/lib/service.ts": 'import type { X } from "@/features/auth/private"; export { X } from "../features/auth/private";',
    "src/renderer/features/auth/private.ts": "export interface X {}",
  });
  assert.equal(errors.filter((error) => error.includes("forbidden dependency")).length, 2);
  assert.equal(errors.filter((error) => error.includes("public API")).length, 2);
});
test("allows feature internals and approved public sibling dependencies", () => {
  assert.deepEqual(check({
    "src/renderer/features/exam-day/route.ts": 'import { x } from "./private"; import { auth } from "@/features/auth";',
    "src/renderer/features/exam-day/private.ts": "export const x = 1;",
    "src/renderer/features/auth/index.ts": "export const auth = true;",
  }), []);
});
test("detects package cycles", () => {
  assert.ok(check({
    "src/renderer/app/index.ts": 'import "@/features/auth";',
    "src/renderer/features/auth/index.ts": 'import "@/app";',
  }).some((error) => error.includes("package cycle:")));
});
test("reports unresolved aliases and nonliteral dynamic imports", () => {
  const errors = check({ "src/renderer/app/index.ts": 'import "@/missing"; import(variable);' });
  assert.ok(errors.some((error) => error.includes("unresolved first-party")));
  assert.ok(errors.some((error) => error.includes("nonliteral import")));
});
test("checks dynamic imports, re-exports and import type expressions", () => {
  const errors = check({
    "src/shared/domain/model.ts": 'export * from "../../main/service"; type T = import("../../main/service").T; import("../../main/service");',
    "src/main/service.ts": "export type T = string;",
  });
  assert.equal(errors.filter((error) => error.includes("forbidden dependency")).length, 3);
});
test("normalizes Windows fixture paths and enforces process separation in tests", () => {
  const errors = check({
    "src\\renderer\\app\\bridge.test.ts": 'import "../../main/service";',
    "src\\main\\service.ts": "export {};",
  });
  assert.ok(errors.some((error) => error.includes("forbidden dependency")));
});
test("rejects deep feature index imports via both alias and relative paths", () => {
  const errors = check({
    "src/renderer/app/page.ts": 'import "@/features/auth/private"; import "../features/auth/private";',
    "src/renderer/features/auth/private/index.ts": "export {};",
  });
  assert.equal(errors.filter((error) => error.includes("public API")).length, 2);
});
test("rejects bare Node builtins and Electron namespace paths in renderer", () => {
  const errors = check({
    "src/renderer/app/page.ts": 'import "fs"; import "path"; import "node:crypto"; import "electron/main"; import "electron/renderer";',
  });
  assert.equal(errors.filter((error) => error.includes("external dependency forbidden")).length, 5);
});
test("production preload only imports the Electron bridge and bundled local contracts", () => {
  const errors = check({
    "src/preload/index.ts": 'import "electron"; import "node:fs"; import "third-party-runtime";',
  });
  assert.equal(errors.filter((error) => error.includes("external dependency forbidden")).length, 2);
});
test("rejects retired enrollment routes and WebSocket clients outside tests", () => {
  const errors = check({
    "src/renderer/api/legacy.ts": 'export const status = (id) => fetch(`/exam-enrollments/${id}`);',
    "src/renderer/lib/socket.ts": "export const open = (url) => new WebSocket(url);",
    "src/renderer/api/start.ts": 'export const start = () => fetch("/exam-sessions/start");',
    "src/renderer/lib/indirect.ts": 'export const open = (url) => new globalThis["WebSocket"](url);',
    "src/renderer/api/legacy.test.ts": 'it("names /exam-enrollments in a test", () => {});',
  });
  assert.equal(errors.filter((error) => error.includes("retired")).length, 4);
});
test("rejects exam-session calls anywhere in production source", () => {
  const errors = check({ "src/renderer/api/exam.ts": 'export const read = () => fetch("/exam-sessions/x");' });
  assert.equal(errors.filter((error) => error.includes("retired route /exam-sessions")).length, 1);
});

test("lets every layer read the string catalogs, and keeps the desktop catalog free of renderer code", () => {
  const errors = check({
    "src/shared/strings/desktop.ts": 'import type { D } from "@shared/domain/d"; import "@/lib/x";',
    "src/shared/domain/d.ts": "export type D = 1;",
    "src/renderer/strings/index.ts": 'import "@/shared/strings/en"; import "@shared/strings/desktop";',
    "src/renderer/shared/strings/en.ts": "export {};",
    "src/renderer/features/auth/view.ts": 'import "@/strings";',
    "src/renderer/lib/x.ts": 'import "@/strings";',
    "src/main/window.ts": 'import "@shared/strings/desktop";',
  });
  assert.deepEqual(errors.filter((error) => error.includes("forbidden")).map((error) => error.split(": ").slice(1).join(": ")),
    ["forbidden dependency strings -> renderer:lib (@/lib/x)"]);
});

const ET = "src/renderer/features/exam-taking/";
test("keeps exam-taking's sub-slices in their direction, with type-only imports exempt", () => {
  const errors = check({
    [`${ET}answers/engine.ts`]: 'import "../player/View"; import type { S } from "../session/useThing"; import "../question-types/rules"; import "../attemptService";',
    [`${ET}player/View.tsx`]: 'import "../answers/engine"; import "../ExamRoute";',
    [`${ET}session/useThing.ts`]: 'export type S = 1; import "../answers/engine"; import "../player/View";',
    [`${ET}question-types/rules.ts`]: 'import "@/strings";',
    [`${ET}attemptService.ts`]: "export {};",
    "src/renderer/strings/index.ts": "export {};",
    [`${ET}ExamRoute.tsx`]: 'import "./session/useThing";',
  });
  const direction = errors.filter((error) => error.includes("may not depend on"));
  assert.deepEqual(direction.map((error) => error.split(":")[0]), [`${ET}answers/engine.ts`, `${ET}player/View.tsx`, `${ET}player/View.tsx`]);
  assert.ok(direction.some((error) => error.includes("the route")));
});
test("keeps exam-taking's engines free of UI and copy at runtime", () => {
  const errors = check({
    [`${ET}answers/a.ts`]: 'import { useState } from "react"; import "@/shared/ui/x"; import "@/strings"; import type { T } from "@/shared/ui/x";',
    [`${ET}submission/b.ts`]: 'import "@/features/a11y-profile";',
    [`${ET}question-types/c.ts`]: 'import "@/strings";',
    "src/renderer/shared/ui/x.ts": "export type T = 1;",
    "src/renderer/features/a11y-profile/index.ts": "export {};",
    "src/renderer/strings/index.ts": "export {};",
  });
  assert.equal(errors.filter((error) => error.includes("UI-free")).length, 4);
});
test("allows question-type comparisons only inside question-types/", () => {
  const errors = check({
    [`${ET}answers/a.ts`]: 'export const f = (q, a) => q.questionType === "Coding" || "essay" !== a.kind || a.kind === "network";',
    [`${ET}question-types/b.ts`]: 'export const f = (q) => q.questionType === "Coding";',
    [`${ET}answers/a.test.ts`]: 'export const f = (q) => q.questionType === "Coding";',
  });
  assert.equal(errors.filter((error) => error.includes("compares a question type")).length, 2);
});
test("warns on feature files over 300 lines and fails new ones over 400 or pinned ones that grow", () => {
  const lines = (count) => "x\n".repeat(count);
  const { warnings, errors } = checkSizes(new Map([
    ["src/renderer/features/auth/a.ts", lines(301)],
    ["src/renderer/features/auth/b.ts", lines(401)],
    ["src/renderer/features/auth/b.test.ts", lines(900)],
    ["src/renderer/features/exam-day/machine/controller.ts", lines(412)],
    ["src/renderer/features/device-check/hooks/useDeviceCheck.ts", lines(461)],
    ["src/renderer/lib/big.ts", lines(900)],
  ]));
  assert.deepEqual(warnings.map((warning) => warning.split(":")[0]),
    ["src/renderer/features/auth/a.ts", "src/renderer/features/exam-day/machine/controller.ts"]);
  assert.deepEqual(errors.map((error) => error.split(":")[0]),
    ["src/renderer/features/auth/b.ts", "src/renderer/features/device-check/hooks/useDeviceCheck.ts"]);
});
