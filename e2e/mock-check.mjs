// Dry run of the desktop helpers against the local mock backend (SE1234 / 123 from fixtures/backend-mock).
import { tmpdir } from "node:os";
import path from "node:path";
import { launchDesktop, signIn, driveExamDay, inPlayer, attemptIdOf, openQuestion, currentQuestionNumber, waitSaved, mainText, liveTexts, axeScreen } from "./lib/desktop.mjs";

const R = "http://localhost:5173";
const prof = path.join(tmpdir(), `learnable-mock-${Date.now()}`);
const sleep = ms => new Promise(r => setTimeout(r, ms));
await fetch("http://127.0.0.1:4000/dev/reset", { method: "POST" });
let d = await launchDesktop(prof, { rendererUrl: R });
await signIn(d.page, "SE1234", "123");
await driveExamDay(d.page, { stop: () => inPlayer(d.page), timeoutMs: 4 * 60_000, onScreen: async h => console.log("screen:", h, JSON.stringify(await axeScreen(d.page)).slice(0, 300)) });
const A = d.page; const attempt = attemptIdOf(A);
console.log("attempt", attempt);
await openQuestion(A, 1);
await A.keyboard.press("Alt+1"); await sleep(800); await waitSaved(A); console.log("q1 saved");
const cdp = await A.context().newCDPSession(A);
await cdp.send("Network.enable");
await cdp.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
await A.keyboard.press("Alt+N"); await sleep(800); await A.keyboard.press("Alt+2"); await sleep(4000);
console.log("OFFLINE text:", (await mainText(A)).split("\n").filter(l => /save|offline|device|reach/i.test(l)).join(" | "));
console.log("OFFLINE live:", (await liveTexts(A)).join(" | "));
await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
await waitSaved(A, 120_000); console.log("saved after reconnect");
const snap = await (await fetch(`http://127.0.0.1:4000/api/v1/exam-attempts/${attempt}`, { headers: { authorization: "Bearer x" } })).text();
console.log("answers on mock:", (snap.match(/attemptQuestionId/g) || []).length);
await openQuestion(A, 3);
console.log("timer", await A.getByRole("timer").first().innerText());
await Promise.race([d.app.close().catch(() => {}), sleep(8000)]); try { d.app.process().kill(); } catch {}
await sleep(2000);
d = await launchDesktop(prof, { rendererUrl: R });
await d.page.waitForTimeout(6000);
console.log("after relaunch:", await d.page.locator("h1").first().textContent().catch(() => "?"), d.page.url());
console.log("signed in again:", await signIn(d.page, "SE1234", "123"));
await driveExamDay(d.page, { stop: () => inPlayer(d.page), timeoutMs: 3 * 60_000, onScreen: h => console.log("resume screen:", h) });
await sleep(4000);
console.log("resumed same attempt:", attemptIdOf(d.page) === attempt, "question", await currentQuestionNumber(d.page).catch(() => "contents"));
console.log((await mainText(d.page)).match(/\d+ of \d+ questions answered/)?.[0]);
await Promise.race([d.app.close().catch(() => {}), sleep(8000)]); try { d.app.process().kill(); } catch {}
process.exit(0);
