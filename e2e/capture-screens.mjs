// Screenshots of every exam-day screen for the documents, against the local mock backend (MOCK_FLOW=manual).
//   node e2e/capture-screens.mjs <output folder>
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { launchDesktop, signIn, h1Text, mainText, inPlayer, openQuestion, waitSaved } from "./lib/desktop.mjs";

const OUT = path.resolve(process.argv[2] ?? "screens");
mkdirSync(OUT, { recursive: true });
const MOCK = "http://127.0.0.1:4000";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dev = (p, body) => fetch(`${MOCK}${p}`, { method: "POST", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
const shots = [];
let n = 0;

await dev("/dev/reset"); await dev("/dev/flow", { stage: "reset" }); await dev("/dev/network", { mode: "online" });
const { app, page } = await launchDesktop(path.join(tmpdir(), `learnable-screens-${Date.now()}`), { rendererUrl: "http://localhost:5173", fakeVideo: path.join(import.meta.dirname, "assets/camera.mjpeg") });
async function shot(name, settle = 1200) {
  await sleep(settle);
  await page.mouse.move(0, 0).catch(() => {});
  // "Back (dev)" exists only in development builds: keep it out of the document screenshots.
  await page.evaluate(() => {
    document.querySelectorAll("button").forEach(b => { if (b.textContent.trim() === "Back (dev)") b.style.visibility = "hidden"; });
    // So is the gesture preview panel.
    document.querySelectorAll("aside").forEach(a => { if (/Gesture preview \(development only\)/.test(a.textContent)) a.style.display = "none"; });
    // The fake camera is named after its file path; show a neutral name instead of a local path.
    document.querySelectorAll("button, option, span").forEach(e => { if (e.children.length === 0 && /\.mjpeg$/i.test(e.textContent.trim())) e.textContent = "Test camera"; });
  }).catch(() => {});
  const file = `${String(++n).padStart(2, "0")}-${name}.png`;
  await page.screenshot({ path: path.join(OUT, file) });
  shots.push(`${file}  ${await h1Text(page)}`);
  console.log("saved", file);
}
const waitH1 = async (re, ms = 60_000) => { const t = Date.now() + ms; while (Date.now() < t) { if (re.test(await h1Text(page))) return; await sleep(300); } throw new Error(`no screen ${re}`); };
const click = name => page.getByRole("button", { name, exact: true }).click({ timeout: 10_000 });

// 1 Welcome and sign in
await waitH1(/Welcome/); await shot("welcome");
await page.getByRole("link", { name: /Continue to take an exam/ }).click();
await waitH1(/Sign in/); await shot("sign-in");
await click("Sign in"); await sleep(1500); await shot("sign-in-missing-fields");
await signIn(page, "SE1234", "123");
// 2 Gesture settings, confirm exam, check-in
await waitH1(/Update hand gesture|Is this your exam/);
if (/Update hand gesture/.test(await h1Text(page))) { await shot("update-gesture-settings"); await click("Update"); }
await waitH1(/Is this your exam/); await shot("confirm-exam");
await click("Confirm");
await waitH1(/Wait for check-in/); await shot("wait-for-check-in", 2500);
await dev("/dev/flow", { stage: "waiting" });
// 3 Device check
await waitH1(/Check your camera/); await shot("device-check-started", 2500);
{ const t = Date.now() + 40_000; while (Date.now() < t && !(await page.getByRole("button", { name: /Yes, I hear it/ }).isVisible().catch(() => false))) await sleep(300); }
await page.getByRole("button", { name: /Yes, I hear it/ }).scrollIntoViewIfNeeded().catch(() => {});
await shot("device-check-results", 500);
for (let i = 0; i < 20 && /Check your camera/.test(await h1Text(page)); i++) {
  const text = await mainText(page);
  if (/Continue without camera/.test(text)) await page.getByRole("button", { name: "Continue without camera", exact: true }).click({ timeout: 2000 }).catch(() => {});
  await page.getByRole("button", { name: /Yes, I hear it/ }).click({ timeout: 1000 }).catch(() => {});
  await page.getByRole("button", { name: /^Continue/ }).last().click({ timeout: 1000 }).catch(() => {});
  await sleep(1500);
}
// 4 Notices, waiting room, opening
await waitH1(/What this exam records/); await shot("consent");
await click("I agree");
await waitH1(/Waiting for the exam to be opened/); await shot("waiting-for-opening", 2000);
await dev("/dev/flow", { stage: "open" });
await waitH1(/Review the exam rules/, 90_000); await shot("exam-rules", 2500);
await click("Enter exam");
// 5 Exam player
{ const t = Date.now() + 60_000; while (Date.now() < t && !inPlayer(page)) await sleep(300); }
await shot("player-contents", 4000);
await openQuestion(page, 1); await shot("question-single-choice");
await page.getByRole("radio").nth(1).check(); await shot("question-answered", 1500);
await openQuestion(page, 2); await page.getByRole("checkbox").nth(0).check(); await page.getByRole("checkbox").nth(2).check(); await shot("question-multiple-response", 1500);
await page.getByRole("button", { name: "Flag", exact: true }).click().catch(() => {}); await shot("question-flagged", 800);
await openQuestion(page, 11);
await page.getByRole("textbox").first().fill("A stack is last in, first out, like the undo history. A queue is first in, first out, like a print queue.");
await shot("question-essay", 2000);
await openQuestion(page, 12); await shot("question-plantuml", 3000);
await openQuestion(page, 13); await shot("question-coding", 2000);
const ed = page.getByRole("textbox", { name: /Code editor/ });
await ed.click(); await page.keyboard.press("Control+A"); await page.keyboard.press("Delete");
await page.keyboard.insertText("#include <stdio.h>\nint main(void) {\n    int n, x, s = 0;\n    scanf(\"%d\", &n);\n    while (n--) { scanf(\"%d\", &x); if (x % 2 == 0) s += x; }\n    printf(\"%d\\n\", s);\n    return 0;\n}\n");
await sleep(2500); await click("Run");
{ const t = Date.now() + 30_000; while (Date.now() < t && !/passed|failed/i.test(await page.getByRole("region", { name: "Test results" }).innerText())) await sleep(500); }
await shot("coding-run-passed", 1500);
await page.keyboard.press("Escape"); await page.keyboard.press("F1"); await sleep(1500);
if (await page.getByRole("dialog").count()) { await shot("keyboard-and-gestures-help", 500); await page.keyboard.press("Escape"); }
await dev("/dev/network", { mode: "unreachable" });
await openQuestion(page, 3); await page.getByRole("radio").nth(0).check();
{ const t = Date.now() + 30_000; while (Date.now() < t && !/Offline/.test(await mainText(page))) await sleep(500); }
await shot("offline-answers-kept", 1500);
await dev("/dev/network", { mode: "online" });
await waitSaved(page, 120_000).catch(() => {});
await page.getByRole("button", { name: "Review and submit" }).click(); await shot("review-answers", 2000);
await click("Finish & submit"); await shot("submit-confirmation", 1500);
await click("Confirm submission");
{ const t = Date.now() + 60_000; while (Date.now() < t && inPlayer(page)) await sleep(500); }
await shot("submitted-wait-for-check-out", 4000);
await dev("/dev/flow", { stage: "checkOut" });
{ const t = Date.now() + 60_000; while (Date.now() < t && !/checked out/i.test(await mainText(page))) await sleep(500); }
await shot("checked-out", 2000);

console.log("\n" + shots.join("\n"));
await Promise.race([app.close().catch(() => {}), sleep(8000)]); try { app.process().kill(); } catch {}
process.exit(0);
