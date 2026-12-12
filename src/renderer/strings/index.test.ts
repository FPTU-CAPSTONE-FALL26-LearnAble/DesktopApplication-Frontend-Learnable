import { afterEach, expect, it } from "vitest";
import { setLocale } from "@/shared/strings/catalog";
import { desktop, strings, testDay } from "@/strings";

afterEach(() => setLocale("en"));

it("follows the interface language, shared copy and desktop copy alike", () => {
  const home = strings.home;
  expect(home.title).toBe("Main menu");
  setLocale("vi");
  // Read through `strings` captured before the switch: the namespace is rewritten in place.
  expect(home.title).toBe("Menu chính");
  expect(strings.testDay).toBe(testDay);
  expect(desktop.testDay).toBe(testDay);
  setLocale("en");
  expect(home.title).toBe("Main menu");
});
