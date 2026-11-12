// @vitest-environment node
import { expect, it } from "vitest";
import { createWindowsTopology } from "./windows-topology";

const topology = (exec: () => Promise<string>, platform = "win32") => createWindowsTopology({ platform, exec })();

it("reports the active monitor count as incomplete evidence", async () => {
  expect(await topology(async () => "2\r\n")).toEqual({ outputs: 2, complete: false });
  expect(await topology(async () => "1\r\n")).toEqual({ outputs: 1, complete: false });
});

it("treats failures, junk output and other platforms as unknown rather than a pass", async () => {
  expect(await topology(async () => { throw new Error("timeout"); })).toBeUndefined();
  expect(await topology(async () => "Access denied")).toBeUndefined();
  expect(await topology(async () => "")).toBeUndefined();
  expect(await topology(async () => "1", "linux")).toBeUndefined();
});
