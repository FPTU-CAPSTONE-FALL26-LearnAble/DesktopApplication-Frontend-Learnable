// Lecturer pages of the LearnAble web app, in the installed Microsoft Edge (no browser download needed).
import { chromium } from "@playwright/test";

export async function launchWeb() {
  const browser = await chromium.launch({ channel: "msedge", headless: false });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  return { browser, context };
}

export async function staffSignIn(page, webBase, identifier, password) {
  await page.goto(`${webBase}/login`);
  await page.locator("#identifier").fill(identifier);
  await page.locator("#password").fill(password);
  await page.locator("button[type=submit]").click();
  await page.waitForURL(u => !/\/login/.test(u.pathname), { timeout: 30_000 });
}

/** One student's card in the "Student attendance" list. */
export const studentCard = (page, code) =>
  page.locator("article").filter({ has: page.getByText(code, { exact: true }) });

/** One seat tile of the seating map. */
export const seatTile = (page, code) =>
  page.getByRole("list", { name: "Seats" }).getByRole("listitem").filter({ has: page.getByText(code, { exact: true }) });

export const toastText = page => page.locator("[data-sonner-toast], [role=status], [role=alert]").allInnerTexts().then(t => t.join(" | "));
