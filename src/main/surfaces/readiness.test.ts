import { expect, it } from "vitest";
import { observeSurfaceReadiness } from "./readiness";

it("passes with honest capture coverage when Windows content protection and clipboard clearing are available", () => {
  const r = observeSurfaceReadiness({ platform: "win32", contentProtection: true, clipboardClear: true });
  expect(r["capture-exclusion"]).toMatchObject({ status: "pass" });
  expect(r["capture-exclusion"]!.detail).toMatch(/does not prevent/);
  expect(r["clipboard-clear"]).toMatchObject({ status: "pass" });
  expect(r["clipboard-clear"]!.detail).toMatch(/history/);
});
it("reports unavailable controls as failures without claiming a forbidden condition", () => {
  const r = observeSurfaceReadiness({ platform: "linux", contentProtection: true, clipboardClear: false });
  expect(r["capture-exclusion"]).toMatchObject({ status: "fail" });
  expect(r["clipboard-clear"]).toMatchObject({ status: "fail" });
  expect(r["capture-exclusion"]!.forbidden).toBeUndefined();
});
