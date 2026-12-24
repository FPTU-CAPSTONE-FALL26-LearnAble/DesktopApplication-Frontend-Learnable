// Drives the LearnAble desktop app (Electron) with Playwright: launch, sign in, walk the exam-day steps.
import { _electron } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dirname, "../..");
const ELECTRON = path.join(ROOT, "node_modules/electron/dist/electron.exe");
const SPEECH = path.join(import.meta.dirname, "../assets/speech.wav");
const AXE = readFileSync(path.join(ROOT, "node_modules/axe-core/axe.min.js"), "utf8");

/**
 * One desktop app = one "exam computer". Each profile folder is its own computer as far as the app's local state goes
 * (sign-in vault, answer cache, device id), so two profiles stand in for two computers.
 */
export async function launchDesktop(profileDir, { log = () => {}, rendererUrl, fakeVideo, realCamera = false } = {}) {
  mkdirSync(profileDir, { recursive: true });
  const app = await _electron.launch({
    executablePath: ELECTRON,
    args: [ROOT, `--user-data-dir=${profileDir}`,
      // A fake camera and microphone: the microphone plays a recorded voice so the device check hears speech.
      ...(realCamera ? [] : ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-audio-capture=${SPEECH}`, ...(fakeVideo ? [`--use-file-for-fake-video-capture=${fakeVideo}`] : [])])],
    cwd: ROOT,
    env: { ...process.env, ...(rendererUrl ? { ELECTRON_RENDERER_URL: rendererUrl } : {}) },
    timeout: 90_000,
  });
  app.process().stdout?.on("data", d => log(`[main] ${String(d).trim()}`));
  app.process().stderr?.on("data", d => log(`[main:err] ${String(d).trim()}`));
  const page = await app.firstWindow();
  await page.waitForLoadState("domcontentloaded");
  return { app, page };
}

export const h1Text = page => page.locator("h1").first().textContent({ timeout: 3000 }).then(t => (t ?? "").trim()).catch(() => "");
export const mainText = page => page.locator("body").innerText({ timeout: 3000 }).catch(() => "");

/** Text of every live region / status / alert on the page (what a screen reader is told). */
export const liveTexts = page => page.evaluate(() =>
  [...document.querySelectorAll("[aria-live],[role=status],[role=alert],[role=log]")]
    .map(e => e.textContent.trim()).filter(Boolean));

/** Signs in when the app asks for it. Returns false when the app went on without asking (a kept sign-in or a resume). */
export async function signIn(page, code, password) {
  const box = page.getByRole("textbox", { name: "Student code" });
  const go = page.getByRole("link", { name: /Continue to take an exam/ });
  for (let i = 0; i < 40; i++) {
    if (await box.isVisible().catch(() => false)) break;
    if (await go.isVisible().catch(() => false)) { await go.click({ timeout: 3000 }).catch(() => {}); continue; }
    const h1 = await h1Text(page);
    if (i > 10 && h1 && !/Welcome|Sign in/.test(h1)) return false;
    await page.waitForTimeout(500);
  }
  await box.fill(code);
  await page.getByRole("textbox", { name: "Password" }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  return true;
}

/** axe-core on the current screen; serious and critical WCAG 2.x A/AA violations only. */
export async function axeScreen(page) {
  await page.evaluate(AXE);
  return page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } });
    return r.violations.filter(v => ["serious", "critical"].includes(v.impact))
      .map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 3).map(n => n.target.join(" ")) }));
  });
}

/**
 * Walks the exam-day screens until `stop(h1, text)` is true or the time runs out. Screens that need an answer are
 * answered the way a student would: update gestures, confirm the exam, pass the device check (camera skipped: the
 * fake camera shows no face), accept the notices, enter the exam. `onScreen(h1)` sees every new screen once.
 */
export async function driveExamDay(page, { stop, timeoutMs = 10 * 60_000, onScreen = async () => {}, enter = true } = {}) {
  const until = Date.now() + timeoutMs;
  let last = "";
  const click = (name, opts = {}) => page.getByRole("button", { name, exact: true, ...opts }).click({ timeout: 3000 }).catch(() => {});
  while (Date.now() < until) {
    const h1 = await h1Text(page);
    const text = await mainText(page);
    if (h1 && h1 !== last) { last = h1; await onScreen(h1); }
    if (await stop(h1, text)) return h1;
    if (/Update hand gesture/.test(h1)) await click("Update");
    else if (/Is this your exam/.test(h1)) await click("Confirm");
    else if (/Check your camera/.test(h1)) {
      if (/Continue without camera/.test(text)) await click("Continue without camera");
      await page.getByRole("button", { name: /Yes, I hear it/ }).click({ timeout: 1000 }).catch(() => {});
      await page.getByRole("button", { name: /^Continue/ }).last().click({ timeout: 1000 }).catch(() => {});
    } else if (/What this exam records/.test(h1)) await click("I agree");
    else if (/Review the exam rules/.test(h1) && enter) await click("Enter exam");
    else if (/Unable to confirm|could not/i.test(h1)) await click("Retry connection");
    await page.waitForTimeout(1500);
  }
  throw new Error(`Exam-day flow did not reach the expected screen in time; last screen: "${last}"`);
}

/** True once the exam player shows (its route is /thi/<attemptId>). */
export const inPlayer = page => /#\/thi\//.test(page.url());
export const attemptIdOf = page => page.url().match(/#\/thi\/([0-9a-f-]{36})/)?.[1] ?? null;

export async function openQuestion(page, n) {
  const contents = page.getByRole("button", { name: new RegExp(`^${n} (Unattempted|Answered|Flagged)`) });
  if (await contents.isVisible().catch(() => false)) await contents.click();
  else await page.getByRole("button", { name: new RegExp(`^Question ${n}[,.]`) }).click();
  await page.getByRole("heading", { level: 2, name: new RegExp(`Question ${n} of`) }).first().waitFor({ timeout: 10_000 });
}

export async function currentQuestionNumber(page) {
  // The heading's accessible name can come from aria-labelledby, so read the name, not the heading's own text.
  await page.getByRole("heading", { level: 2, name: /Question \d+ of \d+/ }).first().waitFor({ timeout: 5000 });
  const names = await page.evaluate(() => [...document.querySelectorAll("h2")].map(h => {
    const ids = h.getAttribute("aria-labelledby");
    return h.getAttribute("aria-label") || (ids ? ids.split(/\s+/).map(id => document.getElementById(id)?.textContent ?? "").join(" ") : h.textContent) || "";
  }));
  const m = names.map(n => n.match(/Question (\d+) of/i)).find(Boolean);
  return m ? Number(m[1]) : null;
}

/** Waits until the header says every answer is on the server. */
export async function waitSaved(page, timeout = 30_000) {
  await page.getByText("Answers saved", { exact: true }).first().waitFor({ timeout });
}
