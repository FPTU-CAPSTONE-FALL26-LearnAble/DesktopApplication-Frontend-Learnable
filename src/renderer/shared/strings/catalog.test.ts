/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { afterEach, expect, it } from "vitest";
import { getLocale, localDateFormat, localized, setLocale } from "@/shared/strings/catalog";
import { vi } from "@/shared/strings/vi";

afterEach(() => setLocale("en"));

it("switches a catalog in place, so copy read at the top of a module follows the language", () => {
  const copy = localized(
    { page: { title: "Main menu", count: (n: number) => `${n} items` }, keys: [["G", "guide"]] },
    { page: { title: "Menu chính", count: (n: number) => `${n} mục` }, keys: [["G", "hướng dẫn"]] },
  );
  const page = copy.page;
  const keys = copy.keys;
  expect(page.title).toBe("Main menu");
  setLocale("vi");
  expect(getLocale()).toBe("vi");
  expect(page.title).toBe("Menu chính");
  expect(page.count(3)).toBe("3 mục");
  expect(keys[0][1]).toBe("hướng dẫn");
  expect(document.documentElement.lang).toBe("vi");
  setLocale("en");
  expect(page.title).toBe("Main menu");
  expect(document.documentElement.lang).toBe("en");
});

it("moves the shared catalog and dates to Vietnamese, and leaves English as the default", () => {
  const home = vi.home;
  expect(home.title).toBe("Main menu");
  setLocale("vi");
  expect(home.title).toBe("Menu chính");
  expect(vi.app.feedback.opened("Lịch thi")).toBe("Trang Lịch thi");
  expect(localDateFormat({ month: "long" }).format(new Date(2026, 11, 1))).toMatch(/tháng 12/i);
});
