import { expect, it } from "vitest";
import { frameTheme, supportsMica } from "./frame-theme";

it("offers Mica only on Windows 11 22H2 (build 22621) and later", () => {
  expect(supportsMica("win32", "10.0.26300")).toBe(true);
  expect(supportsMica("win32", "10.0.22621")).toBe(true);
  expect(supportsMica("win32", "10.0.22000")).toBe(false);
  expect(supportsMica("win32", "10.0.19045")).toBe(false);
  expect(supportsMica("win32", "")).toBe(false);
  expect(supportsMica("darwin", "15.1.0")).toBe(false);
});

it("lets Mica show through the window background and window controls", () => {
  expect(frameTheme({ dark: false, highContrast: false, mica: true })).toEqual({ material: "mica", background: "#00000000", edge: "#14000000", text: "#1b1b1b", controls: "#00000000" });
  expect(frameTheme({ dark: true, highContrast: false, mica: true })).toMatchObject({ material: "mica", background: "#00000000", text: "#ffffff" });
});

it("uses Windows' solid frame colours where Mica is unavailable", () => {
  expect(frameTheme({ dark: false, highContrast: false, mica: false })).toMatchObject({ material: "none", background: "#f3f3f3", controls: "#f3f3f3", text: "#1b1b1b" });
  expect(frameTheme({ dark: true, highContrast: false, mica: false })).toMatchObject({ material: "none", background: "#202020", controls: "#202020", text: "#ffffff" });
});

it("uses the user's High Contrast colours with no material, even where Mica is available", () => {
  const theme = frameTheme({ dark: true, highContrast: true, mica: true, systemColors: { window: "#000000", windowText: "#ffff00" } });
  expect(theme).toEqual({ material: "none", background: "#000000", edge: "#ffff00", text: "#ffff00", controls: "#000000" });
  expect(frameTheme({ dark: false, highContrast: true, mica: false })).toMatchObject({ background: "#ffffff", text: "#000000" });
});
