// Face sign-in in the real Electron app, against the local mock backend (no picture leaves this computer or is saved).
//   node e2e/face-check.mjs                 fake camera showing the engraving in assets/, all cases
//   node e2e/face-check.mjs --real-camera   this computer's camera; a person must sit in front of it
//   add --nvda                              also record what real NVDA says (it speaks aloud)
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ROOT, launchDesktop, axeScreen } from "./lib/desktop.mjs";
import { startDevRenderer } from "./lib/devApp.mjs";
import { listenToNvda } from "./lib/nvdaSpeech.mjs";

const REAL = process.argv.includes("--real-camera");
const NVDA = process.argv.includes("--nvda");
const OUT = path.join(import.meta.dirname, "results-face");
const MOCK = "http://127.0.0.1:4000";
const QUESTION = "Are you Dinh Van Noi, student code se190001, from FPT University?";
const sleep = ms => new Promise(r => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });
process.env.LEARNABLE_DEBUG_NO_INPUT_HOOK = "1";

const report = { camera: REAL ? "real" : "fake", nvda: false, checks: [], speech: {} };
const check = (ok, what) => { report.checks.push({ ok: !!ok, what }); console.log(`${ok ? "ok  " : "FAIL"} ${what}`); };
const scenario = s => fetch(`${MOCK}/dev/face`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ scenario: s }) });

if (await fetch(`${MOCK}/health`).then(() => true, () => false)) throw new Error("Port 4000 is already in use; stop that mock backend first.");
const mock = spawn(process.execPath, [path.join(ROOT, "fixtures/backend-mock/server.mjs")], { cwd: ROOT, env: { ...process.env, MOCK_API_PORT: "4000" }, stdio: "ignore" });
let dev, d, nvda, ear;

/** The preview as the student's screen has it: is it shown, is the camera live, and does the picture move? */
const preview = page => page.evaluate(async () => {
  const video = document.querySelector("[data-testid=face-sign-in-panel] video");
  if (!video) return { shown: false };
  const track = video.srcObject?.getVideoTracks()[0];
  if (track) window.__faceTrack = track;
  const from = video.currentTime;
  await new Promise(r => setTimeout(r, 400));
  return { shown: video.getBoundingClientRect().height > 0, live: track?.readyState === "live", moving: video.currentTime > from };
});
const trackState = page => page.evaluate(() => window.__faceTrack?.readyState ?? "none");
const text = (page, t) => page.getByTestId("face-sign-in-panel").getByText(t, { exact: true });

async function toMatching(page, message = "Checking your face.") {
  await page.getByRole("button", { name: "Sign in with face" }).click();
  await text(page, message).waitFor({ timeout: 25_000 }).catch(async e => {
    console.log("Framing failed; the app said:", await page.getByTestId("face-sign-in-panel").innerText(), report.console ?? []);
    throw e;
  });
}
async function speech(name) {
  if (!nvda) return [];
  await sleep(5000);
  const said = ear.take();
  report.speech[name] = said;
  return said;
}

try {
  for (let i = 0; i < 40 && !(await fetch(`${MOCK}/health`).then(r => r.ok, () => false)); i++) await sleep(250);
  dev = await startDevRenderer(ROOT);
  if (NVDA) { nvda = (await import("@guidepup/guidepup")).nvda; await nvda.start(); ear = await listenToNvda(); report.nvda = true; }
  const profile = path.join(OUT, `profile-${Date.now()}`);
  d = await launchDesktop(profile, { rendererUrl: dev.url, realCamera: REAL, fakeVideo: REAL ? undefined : path.join(import.meta.dirname, "assets/camera.mjpeg") });
  const { app, page } = d;
  page.on("console", m => { if (["error", "warning"].includes(m.type())) (report.console ??= []).push(m.text().slice(0, 300)); });
  await page.getByRole("link", { name: /Continue to take an exam/ }).click({ timeout: 60_000 });
  await page.getByRole("button", { name: "Sign in with face" }).waitFor({ timeout: 20_000 });
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.show(); w.focus(); });
  const handle = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getNativeWindowHandle().readUInt32LE(0));
  const front = execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(import.meta.dirname, "lib/foreground.ps1"), "-Handle", String(handle)], { encoding: "utf8" }).trim() === "True";
  if (nvda) check(front, "the app window is in front, so NVDA reads it");
  await page.getByRole("button", { name: "Sign in with face" }).focus();
  await speech("sign-in screen");
  await scenario("slow");

  // 1. Camera stays on until the answer, then the question names the student code.
  await toMatching(page);
  const p1 = await preview(page);
  check(p1.shown && p1.live && p1.moving, `camera picture is on and moving while checking ${JSON.stringify(p1)}`);
  const heading = page.getByRole("heading", { name: QUESTION });
  await heading.waitFor({ timeout: 15_000 });
  check(true, `question shown: ${QUESTION}`);
  check(await heading.evaluate(h => h === document.activeElement), "question has keyboard focus");
  check(await trackState(page) === "ended", "camera is off once the server has answered");
  const axe = await axeScreen(page);
  check(axe.length === 0, `no serious accessibility problems on the question ${JSON.stringify(axe.map(v => v.id))}`);
  if (!REAL) await page.screenshot({ path: path.join(OUT, "question.png") });
  const said = await speech("checking and question");
  if (nvda) {
    const all = said.join(" | ");
    check(/Checking your face/i.test(all), "NVDA said: Checking your face");
    check(/student code se ?190001/i.test(all), "NVDA said the student code in the question");
    await page.keyboard.press("Tab");
    check(/Yes, sign me in/i.test((await speech("Tab from the question")).join(" | ")), "NVDA said the Yes button on Tab");
  }
  await page.keyboard.press("Escape");

  // 2. Cancel while the server is checking.
  await page.getByRole("button", { name: "Sign in with face" }).waitFor();
  await toMatching(page);
  await preview(page);
  await page.getByRole("button", { name: "Cancel" }).click();
  await sleep(300);
  check(await trackState(page) === "ended", "Cancel while checking turns the camera off");
  check(await page.getByRole("button", { name: "Sign in with face" }).evaluate(b => b === document.activeElement), "focus returns to Sign in with face");
  await sleep(2600);
  check(!(await heading.isVisible()), "the late answer does not open the question after Cancel");
  await speech("cancel");

  // 3. Server refuses the face, or is busy first.
  await scenario("busy");
  await toMatching(page, "The server is busy. Please wait.");
  const p3 = await preview(page);
  check(p3.live && p3.moving, "camera stays on through the server-busy retries");
  await heading.waitFor({ timeout: 40_000 });
  await page.keyboard.press("Escape");
  await scenario("no-match");
  await page.getByRole("button", { name: "Sign in with face" }).click();
  await page.getByRole("button", { name: /Try again/i }).waitFor({ timeout: 40_000 });
  check(await page.evaluate(() => !document.querySelector("[data-testid=face-sign-in-panel] video")), "no camera picture after a refusal");
  const refused = (await speech("refused at once")).join(" | ");
  if (nvda) check(/couldn't recognise you/i.test(refused) && !/couldn't recognise you.*Checking your face/i.test(refused), "NVDA does not say Checking after a refusal that comes at once");
  // The same refusal after about the time the dev server takes.
  await page.route("**/auth/face/match", async route => { await sleep(1000); await route.continue(); });
  await page.getByRole("button", { name: /Try again/i }).click();
  await text(page, "Checking your face.").waitFor({ timeout: 25_000 });
  await page.getByRole("button", { name: /Try again/i }).waitFor({ timeout: 15_000 });
  await page.unroute("**/auth/face/match");
  const later = (await speech("refused after 1 s")).join(" | ");
  if (nvda) check(/Checking your face.*couldn't recognise you/i.test(later) && !/couldn't recognise you.*Checking your face/i.test(later), "NVDA says Checking, then the refusal, when the answer takes 1 s");

  // 4. Yes signs in.
  await scenario("match");
  await page.getByRole("button", { name: /Try again/i }).click();
  await heading.waitFor({ timeout: 40_000 });
  await page.getByRole("button", { name: "Yes, sign me in" }).click();
  await page.waitForURL(u => !/dang-nhap/.test(u.hash), { timeout: 20_000 });
  check(true, `Yes signs in and leaves the sign-in screen (${new URL(page.url()).hash})`);
} catch (e) {
  check(false, `stopped: ${e.message.split("\n")[0]}`);
  if (d) console.log((await d.page.locator("body").innerText().catch(() => "")).slice(0, 600));
} finally {
  ear?.close();
  if (nvda) await nvda.stop().catch(() => {});
  if (d) { await Promise.race([d.app.close().catch(() => {}), sleep(6000)]); try { d.app.process().kill(); } catch {} }
  mock.kill();
  await dev?.close().catch(() => {});
  const file = path.join(OUT, `report-${report.camera}${report.nvda ? "-nvda" : ""}.json`);
  writeFileSync(file, JSON.stringify(report, null, 2));
  const failed = report.checks.filter(c => !c.ok).length;
  console.log(`\n${report.checks.length - failed} ok, ${failed} failed. ${file}`);
  process.exit(failed ? 1 : 0);
}
