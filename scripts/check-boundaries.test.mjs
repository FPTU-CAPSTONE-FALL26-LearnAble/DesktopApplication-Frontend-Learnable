import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSources } from "./check-boundaries.mjs";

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
test("allows exam-session calls only behind the development fixture issuer", () => {
  assert.deepEqual(check({
    "src/renderer/api/exam.ts": 'import { developmentIssuer } from "./admission"; export const read = () => fetch("/exam-sessions/x");',
    "src/renderer/api/admission.ts": "export const developmentIssuer = undefined;",
  }), []);
});
