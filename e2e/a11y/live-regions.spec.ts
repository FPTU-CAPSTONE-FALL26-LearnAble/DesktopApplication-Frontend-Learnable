/** Phase 4: what live regions announce when state changes, and whether the region was there first. */
import { test, expect } from "../fixtures";
import { announcements, watchLiveRegions } from "../lib/liveRegions";

test("sign-in errors are announced once, from a region that already existed", async ({ appPage, goto }, testInfo) => {
  await goto("/dang-nhap");
  await watchLiveRegions(appPage);
  await appPage.getByRole("button", { name: "Sign in", exact: true }).focus();
  await appPage.keyboard.press("Enter");
  await appPage.waitForTimeout(800);
  const said = await announcements(appPage);
  await testInfo.attach("announcements.json", { body: JSON.stringify(said, null, 2), contentType: "application/json" });
  const focusedOnError = await appPage.evaluate(() => document.activeElement?.getAttribute("aria-invalid") === "true" || !!document.activeElement?.closest("[role=alert]"));
  expect.soft(said.length > 0 || focusedOnError, "the error reaches the screen reader (announcement or focus)").toBe(true);
  expect.soft(said.filter(a => !a.regionExistedBefore).map(a => a.text), "announced from regions inserted with their text").toEqual([]);
  const texts = said.map(a => a.text);
  expect.soft(texts.length, `no repeated announcement: ${JSON.stringify(texts)}`).toBe(new Set(texts).size);
});

test("coding Run result is announced politely", async ({ appPage, goto }, testInfo) => {
  await goto("/desktop-demos/coding-workspace");
  await watchLiveRegions(appPage);
  await appPage.getByRole("button", { name: "Run" }).focus();
  await appPage.keyboard.press("Enter");
  await appPage.waitForTimeout(3000);
  const said = await announcements(appPage);
  await testInfo.attach("announcements.json", { body: JSON.stringify(said, null, 2), contentType: "application/json" });
  expect.soft(said.length, "something is announced after Run").toBeGreaterThan(0);
  expect.soft(said.filter(a => !a.regionExistedBefore).map(a => a.text), "announced from regions inserted with their text").toEqual([]);
  expect.soft(said.filter(a => a.politeness === "assertive").map(a => a.text), "Run results are not assertive").toEqual([]);
});
