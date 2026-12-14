import { describe, expect, it } from "vitest";
import { desktop } from "@shared/strings/desktop";
import { desktopVi } from "@shared/strings/desktop.vi";

/**
 * Namespaces whose Vietnamese copy is written. Add one here when it is translated: from then on it may no longer
 * point at the English object, and none of its words may still be the English ones (except the names below).
 */
const TRANSLATED: readonly (keyof typeof desktop)[] = [
  "boot", "suspension", "signInAgain", "serviceConnectivity", "blockedResource", "demoRecovery",
  "testDay", "deviceCheck", "preflight", "examEntry", "deviceProtection", "examPlayer",
  "accessibilityPanel", "readAloud", "readAloudControl", "language",
];

/** Words that are the same in both languages. */
const SAME_IN_BOTH = new Set(["LearnAble", "NVDA", "OK", "F1", "Esc", "Ctrl", "Alt", "Shift", "Enter", "Tab", "Camera",
  "PlantUML", "Windows", "Page", "Home", "End", "Up", "Down"]);

/** Sample arguments to try on a catalog function, as many as its arity asks: a number first, then strings or lists. */
const SAMPLES: ((index: number) => unknown)[] = [
  (i) => (i === 0 ? 2 : "x"),
  () => "x",
  () => ["x", "y"],
  (i) => (i === 0 ? ["x", "y"] : 2),
  () => undefined,
];

/** Every leaf of a catalog as [path, value], calling functions with the first sample arguments they accept. */
function leaves(value: unknown, path = ""): [string, unknown][] {
  if (typeof value === "function") {
    const fn = value as (...args: unknown[]) => unknown;
    for (const make of SAMPLES) {
      try {
        return leaves(fn(...Array.from({ length: fn.length }, (_, i) => make(i))), `${path}()`);
      } catch {
        // try the next shape of arguments
      }
    }
    return [[`${path}()`, `<${path} throws on every sample>`]];
  }
  if (Array.isArray(value)) return value.flatMap((item, i) => leaves(item, `${path}[${i}]`));
  if (value && typeof value === "object") return Object.entries(value).flatMap(([key, item]) => leaves(item, path ? `${path}.${key}` : key));
  return [[path, value]];
}

const kind = (value: unknown) => (Array.isArray(value) ? "array" : typeof value);

describe("desktop Vietnamese catalog", () => {
  it("has every slot the English catalog has, of the same kind", () => {
    const problems: string[] = [];
    function compare(english: unknown, vietnamese: unknown, path: string) {
      if (kind(english) !== kind(vietnamese)) return void problems.push(`${path}: ${kind(english)} in English, ${kind(vietnamese)} in Vietnamese`);
      if (Array.isArray(english) && Array.isArray(vietnamese) && english.length !== vietnamese.length) problems.push(`${path}: ${english.length} items in English, ${vietnamese.length} in Vietnamese`);
      if (english && typeof english === "object" && !Array.isArray(english))
        for (const key of Object.keys(english)) compare((english as Record<string, unknown>)[key], (vietnamese as Record<string, unknown>)[key], `${path}.${key}`);
    }
    for (const name of Object.keys(desktop) as (keyof typeof desktop)[]) compare(desktop[name], desktopVi[name], name);
    expect(problems).toEqual([]);
  });

  it("keeps the namespaces not yet translated on the English copy, so the list above stays true", () => {
    const untranslated = (Object.keys(desktop) as (keyof typeof desktop)[]).filter((name) => !TRANSLATED.includes(name));
    for (const name of untranslated) expect(desktopVi[name], `${name} is translated: add it to TRANSLATED`).toBe(desktop[name]);
  });

  it.each(TRANSLATED.map((name) => [name]))("has %s in Vietnamese, with no English left in it", (name) => {
    expect(desktopVi[name]).not.toBe(desktop[name]);
    const english = new Map(leaves(desktop[name], name));
    // Words left once the names that are the same in both languages are taken out: none in "Ctrl + Shift + Enter".
    const words = (value: string) => value.split(/[^\p{L}]+/u).filter((word) => word.length >= 3 && !SAME_IN_BOTH.has(word));
    const leftover = leaves(desktopVi[name], name).filter(([path, value]) =>
      typeof value === "string" && value === english.get(path) && words(value).length > 0);
    expect(leftover).toEqual([]);
  });
});

describe("the exam service's gesture codes in words", () => {
  it("reads a gesture setting in the interface language, not spelled out from the code", () => {
    expect(desktop.testDay.gestureUpdate.binding("OPEN_PALM", "TOGGLE_OPTION_A")).toBe("Open palm: Toggle option a");
    expect(desktopVi.testDay.gestureUpdate.binding("OPEN_PALM", "TOGGLE_OPTION_A")).toBe("Bàn tay mở: Chọn phương án A");
    // A code the catalog does not know is still spelled out, so nothing is left blank.
    expect(desktopVi.testDay.gestureUpdate.binding("WAVE", "NEW_ACTION")).toBe("Wave: New action");
  });
});
