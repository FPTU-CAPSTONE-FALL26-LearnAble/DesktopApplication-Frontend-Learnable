import { describe, expect, it } from "vitest";
import { desktop } from "@shared/strings/desktop";
import { desktopVi } from "@shared/strings/desktop.vi";

/**
 * Namespaces whose Vietnamese copy is written. Add one here when it is translated: from then on it may no longer
 * point at the English object, and none of its words may still be the English ones (except the names below).
 */
const TRANSLATED: readonly (keyof typeof desktop)[] = [];

/** Words that are the same in both languages. */
const SAME_IN_BOTH = new Set(["LearnAble", "NVDA", "OK", "F1", "Esc", "Ctrl", "Alt", "Shift", "Enter", "Tab"]);

/** Sample arguments for a catalog function: numbers, then strings, as the English function's arity asks. */
const sample = (fn: (...args: never[]) => unknown) => fn(...(Array.from({ length: fn.length }, (_, i) => (i === 0 ? 2 : "x")) as never[]));

/** Every leaf of a catalog as [path, value], calling functions with sample arguments. */
function leaves(value: unknown, path = ""): [string, unknown][] {
  if (typeof value === "function") {
    try {
      return leaves(sample(value as (...args: never[]) => unknown), `${path}()`);
    } catch {
      return [[`${path}()`, "<throws on sample arguments>"]];
    }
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
    const leftover = leaves(desktopVi[name], name).filter(([path, value]) =>
      typeof value === "string" && value.trim() !== "" && value === english.get(path) && !SAME_IN_BOTH.has(value) && /[a-z]{3}/i.test(value));
    expect(leftover).toEqual([]);
  });
});
