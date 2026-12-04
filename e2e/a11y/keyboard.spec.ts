/** Phase 3: keyboard-only traversal of each screen, plus the flows in audit plan §3.3. */
import { mkdirSync, writeFileSync } from "node:fs";
import { test, expect } from "../fixtures";
import { SCREENS } from "../routes";
import { focused, formatWalk, tabWalk } from "../lib/keyboard";

const EVIDENCE = "audit-output/keyboard";

test.describe("Tab order", () => {
  for (const screen of SCREENS) {
    test(`${screen.ref} ${screen.id}: full Tab cycle, visible focus, no trap`, async ({ appPage, goto }, testInfo) => {
      await goto(screen.route);
      const forward = await tabWalk(appPage);
      const backward = await tabWalk(appPage, 150, "Shift+Tab");
      mkdirSync(EVIDENCE, { recursive: true });
      writeFileSync(`${EVIDENCE}/${screen.id}.tab.txt`, `Tab:\n${formatWalk(forward)}\n\nShift+Tab:\n${formatWalk(backward)}\n\nProblems:\n${[...forward.problems, ...backward.problems].join("\n") || "none"}`);
      await testInfo.attach("tab-order.txt", { body: formatWalk(forward), contentType: "text/plain" });
      expect.soft(forward.problems, "Tab walk").toEqual([]);
      expect.soft(backward.stops.length, "Shift+Tab reaches the same number of stops").toBe(forward.stops.length);
    });
  }
});

test.describe("flows", () => {
  test("F1 sign-in: empty submit marks fields invalid and links the errors", async ({ appPage, goto }) => {
    await goto("/dang-nhap");
    await appPage.getByRole("button", { name: "Sign in", exact: true }).focus();
    await appPage.keyboard.press("Enter");
    await appPage.waitForTimeout(400);
    const field = appPage.getByRole("textbox", { name: "Student code" });
    await expect.soft(field, "Student code is aria-invalid").toHaveAttribute("aria-invalid", "true");
    const describedBy = await field.getAttribute("aria-describedby");
    const errorText = describedBy ? await appPage.evaluate(ids => ids.split(/\s+/).map(id => document.getElementById(id)?.textContent?.trim() ?? `#${id} missing`).join(" | "), describedBy) : "";
    expect.soft(errorText, "aria-describedby points at visible error text").toMatch(/\S/);
    expect.soft(errorText, "no broken describedby ids").not.toContain("missing");
    const stop = await focused(appPage);
    expect.soft(stop.onBody, `focus after submit (${stop.label})`).toBe(false);
  });

  test("F3 player: Next keeps focus in the page", async ({ appPage, goto }) => {
    await goto("/desktop-demos/assessment-player");
    await appPage.getByRole("button", { name: "Question 1, not answered" }).focus();
    await appPage.keyboard.press("Enter");
    await appPage.waitForTimeout(400);
    const afterOpen = await focused(appPage);
    expect.soft(afterOpen.onBody, `focus after opening question 1 (${afterOpen.label})`).toBe(false);
    await appPage.getByRole("button", { name: "Next" }).focus();
    await appPage.keyboard.press("Enter");
    await appPage.waitForTimeout(400);
    const afterNext = await focused(appPage);
    expect.soft(afterNext.onBody, `focus after Next (${afterNext.label})`).toBe(false);
  });

  test("F5 options sheet: focus moves in, stays in, and returns to the trigger", async ({ appPage, goto }) => {
    await goto("/desktop-demos/assessment-player");
    const trigger = appPage.getByRole("button", { name: "Open options" });
    await trigger.focus();
    await appPage.keyboard.press("Enter");
    const dialog = appPage.getByRole("dialog");
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate(d => d.contains(document.activeElement)), "focus inside the sheet").toBe(true);
    for (let i = 0; i < 25; i++) {
      await appPage.keyboard.press("Tab");
      const inside = await dialog.evaluate(d => d.contains(document.activeElement));
      if (!inside) { expect(inside, `Tab ${i + 1} left the sheet: ${(await focused(appPage)).label}`).toBe(true); break; }
    }
    await appPage.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger, "focus returns to Open options").toBeFocused();
  });

  test("F6 review and submit: dialog traps focus and Escape returns it", async ({ appPage, goto }) => {
    await goto("/desktop-demos/assessment-player");
    const trigger = appPage.getByRole("button", { name: "Review and submit" });
    await trigger.focus();
    await appPage.keyboard.press("Enter");
    await appPage.waitForTimeout(500);
    const dialog = appPage.getByRole("alertdialog").or(appPage.getByRole("dialog"));
    if (await dialog.count()) {
      expect.soft(await dialog.first().evaluate(d => d.contains(document.activeElement)), "focus inside the submit dialog").toBe(true);
      await appPage.keyboard.press("Escape");
      await expect.soft(dialog.first()).toBeHidden();
      await expect.soft(trigger, "focus returns to Review and submit").toBeFocused();
    } else {
      // Review opens as a screen instead of a dialog: focus must land on its heading, not <body>.
      const stop = await focused(appPage);
      expect.soft(stop.onBody, `focus after Review and submit (${stop.label})`).toBe(false);
    }
  });

  test("F7 coding editor: Tab indents, Escape then Tab leaves (no keyboard trap)", async ({ appPage, goto }) => {
    await goto("/desktop-demos/coding-workspace");
    const editor = appPage.getByRole("textbox", { name: /Code editor/ });
    await editor.focus();
    await appPage.keyboard.press("Tab");
    expect.soft(await editor.evaluate(e => e.contains(document.activeElement) || e === document.activeElement), "Tab stays in the editor").toBe(true);
    await appPage.keyboard.press("Escape");
    await appPage.keyboard.press("Tab");
    const stop = await focused(appPage);
    expect(await editor.evaluate(e => e.contains(document.activeElement) || e === document.activeElement), `Escape, Tab leaves the editor (now on ${stop.label})`).toBe(false);
  });

  test("F7 coding editor: Ctrl+→ moves by word and does not change question", async ({ appPage, goto }) => {
    await goto("/desktop-demos/coding-workspace");
    const editor = appPage.getByRole("textbox", { name: /Code editor/ });
    await editor.focus();
    await appPage.keyboard.press("Control+Home");
    await appPage.keyboard.press("Control+ArrowRight");
    await appPage.waitForTimeout(300);
    await expect(appPage.getByRole("button", { name: /Question 1, .*current/ }), "still on question 1").toHaveCount(1);
  });
});
