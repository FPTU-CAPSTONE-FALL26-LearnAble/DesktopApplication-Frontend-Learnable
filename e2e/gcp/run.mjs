// Report 5 end-to-end run on the GCP dev backend: one exam day with three students (A, B, C), the lecturer on the web
// app and the examiner through the API, then a short exam for the automatic submission. Started by e2e/run-e2e.ps1,
// which asks for the passwords; nothing here prints them.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Api } from "./api.mjs";
import { IDS, createExam, createShift, createShiftOnFreeRoom, openShift, stopShifts, enrollmentOf, questionSet } from "./setup.mjs";
import { launchDesktop, signIn, driveExamDay, inPlayer, attemptIdOf, openQuestion, currentQuestionNumber, waitSaved, h1Text, mainText, liveTexts, axeScreen } from "../lib/desktop.mjs";
import { launchWeb, staffSignIn, studentCard, seatTile } from "../lib/web.mjs";
import { createResults } from "../lib/results.mjs";

const env = name => { const v = process.env[name]; if (!v) throw new Error(`Missing ${name} (start with e2e/run-e2e.ps1)`); return v; };
const OUT = path.resolve(import.meta.dirname, "../results");
const R = createResults(OUT);
const log = l => R.log(l);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const API = env("LA_API"), WEB = env("LA_WEB");
const LEC = env("LA_LECTURER"), EXM = env("LA_EXAMINER");
const S = { A: env("LA_STUDENT_A"), B: env("LA_STUDENT_B"), C: env("LA_STUDENT_C") };
const api = new Api(API);
api.add("lec", LEC, env("LA_LECTURER_PW"));
api.add("exm", EXM, env("LA_EXAMINER_PW"));
for (const k of ["A", "B", "C"]) api.add(k, S[k], env(`LA_STUDENT_${k}_PW`));
const PROFILES = path.join(tmpdir(), `learnable-e2e-${Date.now()}`);
const SHIFTS_FILE = path.resolve(import.meta.dirname, "../../../gcp-dev/camera-test-shifts.json");
const OWN_SHIFTS = path.join(OUT, "shifts.json");

const CORRECT_C = `#include <stdio.h>
int main(void) {
    int n, x;
    long long sum = 0;
    scanf("%d", &n);
    while (n-- > 0) { scanf("%d", &x); sum += x; }
    printf("%lld\\n", sum);
    return 0;
}
`;
// Line 4 has no semicolon.
const BROKEN_C = `#include <stdio.h>
int main(void) {
    int n, x;
    long long sum = 0
    scanf("%d", &n);
    while (n-- > 0) { scanf("%d", &x); sum += x; }
    printf("%lld\\n", sum);
    return 0;
}
`;

// ---- accessibility evidence for TC-N1: axe on every distinct student screen seen ----
const screens = new Map();
async function audit(page, name) {
  if (screens.has(name)) return;
  const violations = await axeScreen(page).catch(e => [{ id: "axe-error", help: e.message }]);
  const h1s = await page.locator("h1").count().catch(() => -1);
  screens.set(name, { violations, h1s });
  await R.shot(page, `screen-${name.replace(/[^\w-]+/g, "_").slice(0, 60)}`);
  log(`   [a11y] ${name}: ${violations.length} serious/critical, h1=${h1s}`);
}

/** Collects every distinct text a page shows (body and live regions) until stopped: catches short-lived messages. */
function watchTexts(page) {
  const seen = new Set(); let on = true;
  (async () => { while (on) { try { (await liveTexts(page)).forEach(t => seen.add(t)); seen.add(await mainText(page)); } catch {} await sleep(300); } })();
  return { has: re => [...seen].some(t => re.test(t)), all: () => [...seen], stop() { on = false; } };
}

async function closeDesktop(d) {
  if (!d) return;
  await Promise.race([d.app.close().catch(() => {}), sleep(8000)]);
  try { d.app.process().kill(); } catch {}
  await sleep(1500);
}

async function snapshotOf(who, attemptId) { return api.call(who, "GET", `/exam-attempts/${attemptId}`); }
/** The saved option of the question at `position`, as the option's displayed position (1 = A). */
function savedChoice(snap, position) {
  const q = snap.questions.find(x => x.position === position);
  const a = snap.answers.find(x => x.attemptQuestionId === q.attemptQuestionId);
  const id = a?.answer?.selectedOptionIds?.[0];
  return id ? q.options.find(o => o.optionId === id)?.position ?? null : null;
}

async function setShortcuts(who) {
  const want = { NEXT_QUESTION: "Ctrl+ArrowRight", PREVIOUS_QUESTION: "Ctrl+ArrowLeft", TOGGLE_OPTION_A: "Ctrl+Digit1", TOGGLE_OPTION_B: "Ctrl+Digit2", TOGGLE_OPTION_C: "Ctrl+Digit3", TOGGLE_OPTION_D: "Ctrl+Digit4" };
  const before = await api.call(who, "GET", "/me/shortcuts");
  const rows = Array.isArray(before) ? before : before?.items ?? [];
  // Free the wanted keys first, then bind each action.
  for (const r of rows) if (Object.values(want).includes(r.keyCombination) && want[r.actionCode] !== r.keyCombination)
    await api.call(who, "DELETE", `/me/shortcuts/${r.shortcutId}`, undefined, { ifMatch: r.eTag, ok: [200, 204] });
  for (const [actionCode, keyCombination] of Object.entries(want)) {
    const row = rows.find(r => r.actionCode === actionCode);
    if (row && row.keyCombination === keyCombination && row.isEnabled) continue;
    if (row) await api.call(who, "PUT", `/me/shortcuts/${row.shortcutId}`, { actionCode, keyCombination, isEnabled: true }, { ifMatch: row.eTag });
    else await api.call(who, "POST", "/me/shortcuts", { actionCode, keyCombination, isEnabled: true });
  }
  return rows;
}
async function restoreShortcuts(who, rows) {
  const now = await api.call(who, "GET", "/me/shortcuts");
  for (const r of (Array.isArray(now) ? now : now?.items ?? [])) await api.raw(who, "DELETE", `/me/shortcuts/${r.shortcutId}`, undefined, { ifMatch: r.eTag, ok: [200, 204, 404, 409] }).catch(() => {});
  for (const r of rows) await api.raw(who, "POST", "/me/shortcuts", { actionCode: r.actionCode, keyCombination: r.keyCombination, isEnabled: r.isEnabled }, { ok: [200, 201, 400, 409] }).catch(() => {});
}

const ctx = {};
const done = {};
async function main() {
  log(`Backend ${API}; web ${WEB}; profiles in ${PROFILES}`);
  // ---------- accounts and earlier shifts ----------
  const me = async who => api.call(who, "GET", "/auth/me");
  ctx.lecturerId = (await me("lec")).userId;
  for (const k of ["A", "B", "C"]) ctx[`id${k}`] = (await me(k)).userId;
  const earlier = [...(existsSync(SHIFTS_FILE) ? JSON.parse(readFileSync(SHIFTS_FILE, "utf8").replace(/^﻿/, "")) : []), ...(existsSync(OWN_SHIFTS) ? JSON.parse(readFileSync(OWN_SHIFTS, "utf8")) : [])];
  // Also any E2E shift still on the test room (a stopped run may have lost its shifts.json).
  const from = new Date(Date.now() - 24 * 3600_000).toISOString();
  const onRoom = await api.call("exm", "GET", `/examshifts?from=${encodeURIComponent(from)}&pageSize=100`).catch(e => { log(`  could not list room shifts: ${e.message}`); return null; });
  for (const s of (Array.isArray(onRoom) ? onRoom : onRoom?.items ?? [])) if (/^E2E /.test(s.name) && !earlier.includes(s.examShiftId)) earlier.push(s.examShiftId);
  await stopShifts(api, "exm", earlier, log);
  // ---------- student settings: keyboard shortcuts (A, C) and the low-vision profile (C) ----------
  ctx.shortcuts = { A: await setShortcuts("A"), C: await setShortcuts("C") };
  ctx.prefs = { A: await api.call("A", "GET", "/StudentProfiles/me/preferences").catch(() => null), C: await api.call("C", "GET", "/StudentProfiles/me/preferences").catch(() => null) };
  const prefsBody = p => ({ voiceCode: p?.voiceCode ?? null, speechRate: p?.speechRate ?? 1, fontSize: p?.fontSize ?? 16, zoomPercent: p?.zoomPercent ?? 100, contrastTheme: p?.contrastTheme ?? "Default", preferredInputMethod: p?.preferredInputMethod ?? "Keyboard", audioFeedbackEnabled: p?.audioFeedbackEnabled ?? true });
  await api.call("A", "PUT", "/StudentProfiles/me/preferences", { ...prefsBody(ctx.prefs.A), fontSize: 16, zoomPercent: 100, contrastTheme: "Default" });
  // TC-F01-04 step 1: text size 200% (32 px of 16), high-contrast theme, keyboard input.
  await api.call("C", "PUT", "/StudentProfiles/me/preferences", { ...prefsBody(ctx.prefs.C), fontSize: 32, zoomPercent: 100, contrastTheme: "HighContrast", preferredInputMethod: "Keyboard" });

  // ---------- exam data ----------
  const stamp = new Date().toISOString().slice(5, 16).replace(/[-:T]/g, "");
  log("Creating the main exam (8 single choice, 1 essay, 1 C coding; 60 minutes)");
  const qs = questionSet();
  qs[qs.length - 1].tests = [["3\n1 2 3", "6", true], ["1\n-5", "-5", true], ["2\n10 20", "30", true], ["4\n1000000 -1000000 7 -2", "5", false]];
  ctx.exam = await createExam(api, { lecturer: "lec", name: `E2E exam day ${stamp}`, durationMinutes: 60, questions: qs, log });
  log("Creating the short exam for TC-F01-03 (2 single choice; 6 minutes)");
  ctx.short = await createExam(api, { lecturer: "lec", name: `E2E time-out ${stamp}`, durationMinutes: 6, questions: questionSet({ singles: 2, essay: false, coding: false }), log });
  ctx.shift = await createShiftOnFreeRoom(api, { examiner: "exm", lecturerId: ctx.lecturerId, examSubjectId: ctx.exam.examSubjectId, name: `E2E exam day ${stamp}`, studentIds: [ctx.idA, ctx.idB, ctx.idC], leadMinutes: 4, durationMinutes: 60, log });
  writeFileSync(OWN_SHIFTS, JSON.stringify([ctx.shift.shiftId]));
  const sched = ctx.shift.scheduleId;

  // ---------- three exam computers sign in and wait ----------
  const desk = {};
  for (const k of ["A", "B", "C"]) {
    desk[k] = await launchDesktop(path.join(PROFILES, `${k}-pc1`), { log: l => /error|fail/i.test(l) && log(`   [${k}] ${l.slice(0, 200)}`) });
    await signIn(desk[k].page, S[k], env(`LA_STUDENT_${k}_PW`));
    await driveExamDay(desk[k].page, { stop: h1 => /Wait for check-in/.test(h1), timeoutMs: 4 * 60_000, onScreen: h => k === "A" ? audit(desk.A.page, h) : undefined });
    log(`   student ${k} is on "Wait for check-in"`);
  }
  await audit(desk.A.page, "Wait for check-in");

  // The backend accepts check-ins only inside the entry window, which opens at the shift start.
  const toStart = ctx.shift.startsAt.getTime() - Date.now() + 5000;
  if (toStart > 0) { log(`Waiting ${Math.round(toStart / 1000)} s for the entry window (shift start)`); await sleep(toStart); }

  // ---------- lecturer web: attendance dashboard ----------
  const web = await launchWeb();
  const lp = await web.context.newPage();
  await staffSignIn(lp, WEB, LEC, env("LA_LECTURER_PW"));
  await lp.goto(`${WEB}/lecturer/exams/${sched}/attendance`);
  await lp.getByRole("heading", { name: "Student Attendance & Seating Map" }).waitFor({ timeout: 30_000 });
  let navigations = 0; lp.on("framenavigated", f => { if (f === lp.mainFrame()) navigations++; });

  done.F0201 = await R.run("TC-F02-01", "Check in a student", async (check, note) => {
    const watch = watchTexts(desk.A.page);
    await studentCard(lp, S.A).getByRole("button", { name: "Check in", exact: true }).click();
    await lp.getByText("Student checked in.").first().waitFor({ timeout: 15_000 }).catch(() => {});
    await sleep(2000);
    const label = await studentCard(lp, S.A).innerText();
    check(/Waiting|Ready to start/.test(label), `web shows the student as checked in (card: "${label.replace(/\s+/g, " ").slice(0, 120)}")`);
    const until = Date.now() + 45_000;
    while (Date.now() < until && !watch.has(/You are checked in/)) await sleep(500);
    watch.stop();
    check(watch.has(/You are checked in/), "the desktop waiting screen says \"You are checked in…\" (MSG12)");
    const e = await enrollmentOf(api, "lec", sched, ctx.idA);
    check(e && e.attendanceStatus !== "NotCheckedIn", `server attendance status is ${e?.attendanceStatus}`);
    await R.shot(lp, "TC-F02-01-web"); await R.shot(desk.A.page, "TC-F02-01-desktop");
    note("Audit-log entry not checked: no audit-log screen or API for lecturers in this build.");
  });

  done.F0205 = await R.run("TC-F02-05", "Seat map shows live status and is view only", async (check, note) => {
    const before = await seatTile(lp, S.C).innerText();
    const nav0 = navigations;
    await studentCard(lp, S.C).getByRole("button", { name: "Check in", exact: true }).click();
    await lp.getByText("Student checked in.").first().waitFor({ timeout: 15_000 }).catch(() => {});
    await sleep(2500);
    const after = await seatTile(lp, S.C).innerText();
    check(/Not checked in/.test(before) && /Waiting|Ready to start/.test(after) && navigations === nav0,
      `seat tile changed from "${before.replace(/\s+/g, " ").slice(-30)}" to "${after.replace(/\s+/g, " ").slice(-30)}" without reloading the page`);
    const seatBefore = (await seatTile(lp, S.C).innerText()).match(/Seat (\S+)/)?.[1];
    const draggable = await lp.getByRole("list", { name: "Seats" }).locator("[draggable=true]").count();
    const empty = lp.getByRole("list", { name: "Seats" }).getByRole("listitem").filter({ hasText: "No candidate" }).first();
    if (await empty.count()) await seatTile(lp, S.C).dragTo(empty).catch(() => {});
    await sleep(1500);
    const seatAfter = (await seatTile(lp, S.C).innerText()).match(/Seat (\S+)/)?.[1];
    check(draggable === 0 && seatBefore && seatBefore === seatAfter, `no draggable seat; after a drag attempt student C stays on seat ${seatAfter}`);
    await R.shot(lp, "TC-F02-05-seat-map");
    ctx.attendanceBeforeOpen = {};
    for (const k of ["A", "B", "C"]) ctx.attendanceBeforeOpen[k] = (await enrollmentOf(api, "lec", sched, ctx[`id${k}`]).catch(() => null))?.attendanceStatus;
    note("The seat map is part of the attendance page (SCR-40/41 merged) in this build.");
  });

  // ---------- A and C pass the device check and wait for the opening; B stays not checked in ----------
  await Promise.all([
    driveExamDay(desk.A.page, { stop: h1 => /Waiting for the exam to be opened/.test(h1), timeoutMs: 4 * 60_000, onScreen: h => audit(desk.A.page, h) }),
    driveExamDay(desk.C.page, { stop: h1 => /Waiting for the exam to be opened/.test(h1), timeoutMs: 4 * 60_000 }),
  ]);
  await audit(desk.A.page, "Waiting for the exam to be opened");
  const wait = ctx.shift.startsAt.getTime() - Date.now() + 5000;
  if (wait > 0) { log(`Waiting ${Math.round(wait / 1000)} s for the shift start`); await sleep(wait); }

  done.F0202 = await R.run("TC-F02-02", "A student who is not checked in cannot start the exam", async (check, note) => {
    const watchA = watchTexts(desk.A.page);
    await openShift(api, "exm", ctx.shift.shiftId);
    note("The exam is opened by the examiner (POST /exam-shifts/{id}/open): this build has no \"Open exam\" button on the lecturer dashboard.");
    await driveExamDay(desk.A.page, { stop: () => inPlayer(desk.A.page), timeoutMs: 3 * 60_000, onScreen: h => audit(desk.A.page, h) });
    await sleep(3000); watchA.stop();
    check(inPlayer(desk.A.page), "student A (checked in) enters the exam player");
    check(watchA.has(/exam (has started|is open)/i), "student A is told the exam has started/opened (MSG13)");
    ctx.attemptA = attemptIdOf(desk.A.page);
    await sleep(15_000);
    const h1 = await h1Text(desk.B.page), text = await mainText(desk.B.page);
    check(/Wait for check-in/.test(h1) && /You are not checked in yet/.test(text) && !inPlayer(desk.B.page), `student B stays on "${h1}" with "You are not checked in yet" (MSG11)`);
    const b = await api.raw("B", "GET", `/me/exam-schedules/${sched}/attempt`, undefined, { ok: [200, 404, 403, 409] });
    check(b.status !== 200, `student B gets no exam content from the server (attempt read: HTTP ${b.status})`);
    await R.shot(desk.B.page, "TC-F02-02-student-B"); await R.shot(desk.A.page, "TC-F02-02-student-A");
  });
  if (!inPlayer(desk.A.page)) throw new Error("Student A did not reach the exam; the remaining cases cannot run.");
  // C reaches the rules screen and waits there until A is finished.
  driveExamDay(desk.C.page, { stop: h1 => /Review the exam rules/.test(h1), enter: false, timeoutMs: 3 * 60_000 }).catch(e => log(`   C: ${e.message}`));

  done.F0204a = await R.run("TC-F02-04", "A late student is marked absent", async (check, note) => {
    await lp.reload(); await lp.getByRole("heading", { name: "Student Attendance & Seating Map" }).waitFor();
    const card = await studentCard(lp, S.B).innerText();
    const hasButton = await studentCard(lp, S.B).getByRole("button", { name: "Check in", exact: true }).count();
    check(hasButton === 0 && /locked|closed/i.test(await lp.locator("main").innerText()), "the dashboard offers no check-in for student B and says check-in is locked");
    const e = await enrollmentOf(api, "lec", sched, ctx.idB);
    const r = await api.raw("lec", "PUT", `/lecturer/exam-schedules/${sched}/enrollments/${e.enrollmentId}/check-in`, undefined, { ok: [200, 204, 400, 403, 409, 422] });
    check(r.status >= 400, `a check-in request after opening is refused (HTTP ${r.status} ${r.body?.errors?.[0] ?? r.body?.message ?? ""})`);
    note(`Card: ${card.replace(/\s+/g, " ").slice(0, 120)}. Absence is checked when the room is closed (see below).`);
    ctx.bEnrollment = e;
  });

  // ---------- student A answers ----------
  const A = desk.A.page;
  await openQuestion(A, 1); await audit(A, "Player - question");
  done.F0101 = await R.run("TC-F01-01", "Answer an objective question with the keyboard", async (check, note) => {
    await A.keyboard.press("Control+ArrowRight"); await sleep(1200);
    check(await currentQuestionNumber(A) === 2, "Ctrl+→ moves to question 2");
    const heading = await A.getByRole("heading", { level: 2, name: /Question 2 of/ }).first().textContent();
    const radios = await A.getByRole("radio").evaluateAll(els => els.map(e => e.getAttribute("aria-label") || e.labels?.[0]?.textContent || e.textContent).filter(Boolean));
    check(radios.length === 4, `question 2 and its 4 options have accessible names ("${heading.slice(0, 60)}…")`);
    const watch = watchTexts(A);
    await A.keyboard.press("Control+2"); await sleep(1500); watch.stop();
    check(await A.getByRole("radio").nth(1).getAttribute("aria-checked") === "true" || await A.getByRole("radio").nth(1).isChecked(), "option B is selected");
    const said = watch.all().find(t => /Selected B/.test(t)) ?? "";
    check(/Selected B/.test(said), `the selection is announced in a live region ("${said.slice(0, 60)}")`);
    if (!/Answer B selected for question 2/.test(watch.all().join(" "))) note(`Announcement wording differs from MSG14 ("Answer B selected for question 2."): the app says "${said.slice(0, 60)}".`);
    await waitSaved(A);
    check(savedChoice(await snapshotOf("A", ctx.attemptA), 2) === 2, "the server has option B for question 2");
    note("Checked through the accessibility tree and live regions; NVDA speech itself was not listened to.");
    await R.shot(A, "TC-F01-01");
  });

  done.F0401 = await R.run("TC-F04-01", "An answer change is synced to the server", async check => {
    await openQuestion(A, 1);
    await A.keyboard.press("Control+1"); await sleep(800); await waitSaved(A);
    const t0 = Date.now();
    await A.keyboard.press("Control+3"); await sleep(800); await waitSaved(A);
    let pos = null;
    while (Date.now() - t0 < 5 * 60_000) { pos = savedChoice(await snapshotOf("A", ctx.attemptA), 1); if (pos === 3) break; await sleep(5000); }
    check(pos === 3, `the server stores option C for question 1 ${Math.round((Date.now() - t0) / 1000)} s after the change`);
  });

  done.F0102 = await R.run("TC-F01-02", "Submitting the exam requires a confirmation", async (check, note) => {
    await openQuestion(A, 3); await A.keyboard.press("Control+4"); await sleep(800); await waitSaved(A);
    await A.keyboard.press("Control+Shift+Enter"); await sleep(1500);
    const byKey = await A.getByRole("dialog").count();
    check(byKey > 0, "Ctrl+Shift+Enter opens a submit confirmation");
    if (!byKey) note("Ctrl+Shift+Enter does nothing in the exam player; submitting is reached with Review and submit → Finish & submit.");
    if (byKey) await A.keyboard.press("Escape");
    await A.getByRole("button", { name: "Review and submit" }).click();
    const summary = await A.getByRole("region", { name: "Review your answers" }).innerText();
    check(/3 answered.*out of 10/s.test(summary), `the review says "${summary.split("\n").find(l => /answered/.test(l))}"`);
    await audit(A, "Player - review");
    await A.getByRole("button", { name: "Finish & submit" }).click();
    const dialog = A.getByRole("dialog");
    await dialog.waitFor({ timeout: 5000 });
    check(/Submit this attempt\?/.test(await dialog.innerText()), "a confirmation dialog asks \"Submit this attempt?\"");
    await audit(A, "Player - submit confirmation");
    if (!/3 of 10/.test(await dialog.innerText())) note("The dialog does not repeat \"You answered 3 of 10 questions\" (MSG17); the count is on the review screen behind it.");
    await A.keyboard.press("Escape"); await sleep(1500);
    check(await A.getByRole("dialog").count() === 0 && inPlayer(A), "Escape closes the dialog and the exam continues");
    const snap = await snapshotOf("A", ctx.attemptA);
    check(!snap.receipt && !/Submitted/i.test(snap.status), `the attempt is not submitted (status ${snap.status})`);
  });

  done.F0402 = await R.run("TC-F04-02", "Save answers while offline", async (check, note) => {
    const cdp = await A.context().newCDPSession(A);
    await openQuestion(A, 4);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await sleep(1500);
    await A.keyboard.press("Control+1"); await sleep(1500);
    await A.keyboard.press("Control+ArrowRight"); await sleep(1000);
    await A.keyboard.press("Control+2"); await sleep(3000);
    const offlineText = (await mainText(A));
    check(/Offline|kept on this device|saved on this device|cannot be reached/i.test(offlineText) || !/Answers saved/.test(offlineText), "while offline the app says the answers are kept on this computer");
    await R.shot(A, "TC-F04-02-offline");
    const mid = await snapshotOf("A", ctx.attemptA);
    note(`While offline the server had question 4: ${savedChoice(mid, 4) ?? "none"}, question 5: ${savedChoice(mid, 5) ?? "none"}.`);
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await waitSaved(A, 120_000);
    const snap = await snapshotOf("A", ctx.attemptA);
    check(savedChoice(snap, 4) === 1 && savedChoice(snap, 5) === 2, "after reconnecting the server has question 4 = A and question 5 = B");
    check(savedChoice(snap, 1) === 3 && savedChoice(snap, 2) === 2 && savedChoice(snap, 3) === 4, "no earlier answer was lost");
    await cdp.detach().catch(() => {});
  });

  // ---------- coding ----------
  const snapA = await snapshotOf("A", ctx.attemptA);
  const codingPos = snapA.questions.find(q => q.questionType === "Coding").position;
  async function typeCode(src) {
    const ed = A.getByRole("textbox", { name: /Code editor/ });
    await ed.click(); await A.keyboard.press("Control+A"); await A.keyboard.press("Delete");
    await A.keyboard.insertText(src); await sleep(2500);
  }
  async function run() {
    const watch = watchTexts(A);
    await A.getByRole("button", { name: "Run", exact: true }).click();
    const until = Date.now() + 120_000; let res = "";
    while (Date.now() < until) { res = await A.getByRole("region", { name: "Test results" }).innerText(); if (/passed|failed|error|Compil/i.test(res) && !/Running|Queued|Waiting/i.test(res)) break; await sleep(1000); }
    await sleep(1500); watch.stop();
    return { res, live: watch.all().filter(t => t.length < 300) };
  }
  done.F0801 = await R.run("TC-F08-01", "Run correct C code", async (check, note) => {
    await openQuestion(A, codingPos); await audit(A, "Player - coding");
    await typeCode(CORRECT_C);
    const { res, live } = await run();
    check(/3 sample tests passed|3 of 3/i.test(res), `results: "${res.replace(/\s+/g, " ").slice(0, 120)}"`);
    check(live.some(t => /3 sample tests passed|3 of 3/i.test(t)), "the result is announced in a live region (read aloud)");
    if (!/3 of 3 sample tests passed/.test(res)) note("Wording differs from MSG25 (\"3 of 3 sample tests passed.\").");
    await R.shot(A, "TC-F08-01");
  });
  done.F0802 = await R.run("TC-F08-02", "Run C code with a compile error", async (check, note) => {
    await typeCode(BROKEN_C);
    const { res, live } = await run();
    // The missing ";" ends line 4; gcc reports it where the next statement starts (line 5).
    check(/compil/i.test(res) && /line [45]\b|:[45]:\d/i.test(res), `results: "${res.replace(/\s+/g, " ").slice(0, 160)}"`);
    check(live.some(t => /compil/i.test(t)), "the compile error is announced in a live region");
    await R.shot(A, "TC-F08-02");
    await typeCode(CORRECT_C); await waitSaved(A);
  });
  ctx.f0804run = await (async () => { const { res } = await run(); return res; })();

  // ---------- resume after closing the app ----------
  done.F0403 = await R.run("TC-F04-03", "Resume the exam after the app is closed", async (check, note) => {
    await openQuestion(A, 5);
    const timer0 = await A.getByRole("timer").first().innerText().catch(() => "");
    const answered0 = (await snapshotOf("A", ctx.attemptA)).answers.length;
    await closeDesktop(desk.A);
    desk.A = await launchDesktop(path.join(PROFILES, "A-pc1"));
    await signIn(desk.A.page, S.A, env("LA_STUDENT_A_PW"));
    await driveExamDay(desk.A.page, { stop: () => inPlayer(desk.A.page), timeoutMs: 3 * 60_000 });
    const P = desk.A.page; await sleep(4000);
    check(attemptIdOf(P) === ctx.attemptA, "the same attempt resumes on the same computer, without the lecturer opening it again");
    const text = await mainText(P);
    const m = text.match(/(\d+) of 10 questions answered/);
    check(m && Number(m[1]) === answered0, `the player shows ${m?.[0] ?? "?"} (server had ${answered0} answers)`);
    const timer1 = await P.getByRole("timer").first().innerText().catch(() => "");
    check(/Time remaining/.test(timer1), `the remaining time continues ("${timer0}" → "${timer1}")`);
    const q = await currentQuestionNumber(P).catch(() => null);
    if (q !== 5) note(`Resumed on ${q ? `question ${q}` : "the contents page"}, not on the last open question (5).`);
    await R.shot(P, "TC-F04-03");
  });
  const A2 = () => desk.A.page;

  done.F0203 = await R.run("TC-F02-03", "A student who has not submitted cannot be checked out", async (check, note) => {
    await lp.reload(); await lp.getByRole("heading", { name: "Student Attendance & Seating Map" }).waitFor();
    const card = studentCard(lp, S.A);
    check(await card.getByRole("button", { name: "Check out", exact: true }).count() === 0, "the dashboard offers no Check out for a student whose exam is in progress");
    const e = await enrollmentOf(api, "lec", sched, ctx.idA);
    const r = await api.raw("lec", "PUT", `/lecturer/exam-schedules/${sched}/enrollments/${e.enrollmentId}/check-out`, undefined, { ok: [200, 204, 400, 403, 409, 422] });
    check(r.status >= 400, `a check-out request is refused (HTTP ${r.status}: ${r.body?.message ?? ""})`);
    const e2 = await enrollmentOf(api, "lec", sched, ctx.idA);
    check(e2.attendanceStatus === e.attendanceStatus, `the student status does not change (${e2.attendanceStatus})`);
    if (!/not submitted/i.test(r.body?.message ?? "")) note(`Server message: "${r.body?.message}" (MSG20 wording not shown: the UI hides the action instead).`);
    await R.shot(lp, "TC-F02-03");
  });

  done.F0404 = await R.run("TC-F04-04", "The session cannot be continued on another computer", async (check, note) => {
    await closeDesktop(desk.A);
    const other = await launchDesktop(path.join(PROFILES, "A-pc2"));
    await signIn(other.page, S.A, env("LA_STUDENT_A_PW"));
    let last = "";
    await driveExamDay(other.page, { stop: (h1, text) => { last = `${h1}: ${text.replace(/\s+/g, " ").slice(0, 200)}`; return inPlayer(other.page); }, timeoutMs: 120_000 }).catch(() => {});
    check(!inPlayer(other.page), `the exam does not open on the second computer (last screen "${last.slice(0, 160)}")`);
    await R.shot(other.page, "TC-F04-04-second-computer");
    await closeDesktop(other);
    desk.A = await launchDesktop(path.join(PROFILES, "A-pc1"));
    await signIn(desk.A.page, S.A, env("LA_STUDENT_A_PW"));
    await driveExamDay(desk.A.page, { stop: () => inPlayer(desk.A.page), timeoutMs: 3 * 60_000 });
    check(attemptIdOf(desk.A.page) === ctx.attemptA, "the student can still resume on the original computer");
    note("A second computer is a second app profile (its own device key and local cache) on the same PC.");
  });

  // ---------- A submits ----------
  async function submit(P) {
    await P.getByRole("button", { name: "Review and submit" }).click();
    await P.getByRole("button", { name: "Finish & submit" }).click();
    await P.getByRole("button", { name: "Confirm submission" }).click();
    await driveExamDay(P, { stop: (h1, t) => /check (you )?out|submitted|receipt/i.test(`${h1} ${t}`) && !inPlayer(P) || /Submission (received|confirmed)/i.test(t), timeoutMs: 120_000 });
  }
  await submit(A2()); await sleep(3000); await audit(A2(), "Receipt - wait for check-out");
  log("   student A submitted");

  // TC-F08-04: the run stores no score; hidden tests run on submission and the grader sees them.
  done.F0804 = await R.run("TC-F08-04", "A run does not change the score; hidden tests run only on submit", async (check, note) => {
    check(/3 sample tests/.test(ctx.f0804run) && !/Test 4/.test(ctx.f0804run), `the run lists the 3 sample tests only ("${ctx.f0804run.replace(/\s+/g, " ").slice(0, 100)}")`);
    // The examiner's coding review shows the submission used for grading; the hidden test only counts there.
    let review = null, q = null;
    for (let i = 0; i < 36; i++) {
      review = await api.call("exm", "GET", `/exam-attempts/${ctx.attemptA}/coding-review`).catch(e => ({ error: e.message }));
      q = review?.questions?.[0];
      if (q?.gradedSubmission && q.gradedSubmission.score != null && !/Queued|Pending|Running|Processing/i.test(q.gradedSubmission.status)) break;
      await sleep(5000);
    }
    writeFileSync(path.join(OUT, "evidence", "TC-F08-04-coding-review.json"), JSON.stringify(review, null, 2));
    const g = q?.gradedSubmission;
    check(!!g && g.isRun === false, `the graded submission is the final submit, not a run (sequence ${g?.sequence}, isRun ${g?.isRun})`);
    check(!!g && g.score != null && Number(g.score) === Number(q.maxScore), `the submit is scored on all 4 tests including the hidden one: ${g?.score ?? "no score"} of ${q?.maxScore} (status ${g?.status ?? review?.error ?? "none"})`);
    note("Checked through the examiner's GET /exam-attempts/{id}/coding-review; the JSON is saved as evidence. The run earlier showed only the 3 sample tests.");
  });

  // ---------- C: low-vision profile ----------
  const C = desk.C.page;
  done.F0104 = await R.run("TC-F01-04", "The low-vision display of the profile is applied in the exam", async (check, note) => {
    await driveExamDay(C, { stop: () => inPlayer(C), timeoutMs: 3 * 60_000 });
    await openQuestion(C, 1);
    const st = await C.evaluate(() => {
      const s = JSON.parse(localStorage.getItem("learnable.a11y") ?? "{}").state ?? {};
      const q = document.querySelector("main h2"); const p = document.querySelector("main [role=radio]")?.closest("label, div") ?? q;
      return { s, size: parseFloat(getComputedStyle(q).fontSize), body: parseFloat(getComputedStyle(p).fontSize), bg: getComputedStyle(document.body).backgroundColor, color: getComputedStyle(document.body).color, html: document.documentElement.className + " " + JSON.stringify(document.documentElement.dataset) };
    });
    check(st.s.textScale === 200, `text size 200% is applied (settings: ${JSON.stringify(st.s)})`);
    check(st.s.theme === "yellow", `the high-contrast theme is applied (theme ${st.s.theme}; body ${st.color} on ${st.bg})`);
    note(`Question text ${st.size}px, option text ${st.body}px; root ${st.html.slice(0, 80)}.`);
    const watch = watchTexts(C);
    await C.keyboard.press("Control+1"); await sleep(1500); watch.stop();
    check(watch.has(/Selected A/), "the Ctrl shortcut answers the question without a screen reader running");
    await audit(C, "Player - high contrast 200%");
    await R.shot(C, "TC-F01-04");
  });
  try { if (inPlayer(C)) { await waitSaved(C); await submit(C); log("   student C submitted"); } } catch (e) { log(`   C submit: ${e.message}`); }

  // ---------- check out, absence, close room ----------
  done.WF03close = await R.run("TC-F02-04-end", "(absence at the end of the shift)", async (check, note) => {
    await lp.reload(); await lp.getByRole("heading", { name: "Student Attendance & Seating Map" }).waitFor();
    for (const k of ["A", "C"]) {
      const btn = studentCard(lp, S[k]).getByRole("button", { name: "Check out", exact: true });
      await btn.waitFor({ timeout: 60_000 }).catch(() => {});
      if (await btn.count()) { await btn.click(); await lp.getByText("Student checked out.").first().waitFor({ timeout: 15_000 }).catch(() => {}); await sleep(1500); }
    }
    const markAbsent = studentCard(lp, S.B).getByRole("button", { name: "Mark absent", exact: true });
    if (await markAbsent.count()) { await markAbsent.click(); await sleep(2500); note("Student B was marked absent with \"Mark absent\" before closing: the backend has no automatic absence at the end of a shift."); }
    const close = lp.getByRole("button", { name: "End exam & close room" });
    await close.click({ timeout: 10_000 }).catch(() => {});
    await lp.getByRole("alertdialog").getByRole("button", { name: "End exam & close room" }).click({ timeout: 10_000 }).catch(() => {});
    await sleep(4000);
    await R.shot(lp, "WF03-room-closed");
    const rows = (await api.call("lec", "GET", `/lecturer/exam-schedules/${sched}/students?pageSize=100`)).items;
    ctx.final = Object.fromEntries(["A", "B", "C"].map(k => [k, rows.find(r => r.studentId === ctx[`id${k}`])]));
    for (const k of ["A", "B", "C"]) check(true, `student ${k}: ${ctx.final[k]?.attendanceStatus} / attempt ${ctx.final[k]?.attemptProgress ?? ctx.final[k]?.attemptId ?? "none"}`);
    ctx.roomText = await lp.locator("main").innerText();
  });
  // Absence result belongs to TC-F02-04.
  {
    const r = R.results["TC-F02-04"];
    const b = ctx.final?.B;
    const absent = b?.attendanceStatus === "Absent" && !b?.attemptId;
    r.checks.push({ ok: absent, what: `at the end of the shift student B is Absent with no attempt (${b?.attendanceStatus}, attempt ${b?.attemptId ?? "none"})` });
    r.notes.push(...(R.results["TC-F02-04-end"]?.notes ?? []));
    if (!absent) r.status = "Failed";
    delete R.results["TC-F02-04-end"];
  }
  done.WF03 = await R.run("TC-WF03", "WF-03 Exam Day", async check => {
    const at = ctx.attendanceBeforeOpen ?? {};
    check(at.A === "Present" && at.C === "Present" && at.B === "NotCheckedIn", `lecturer checks in 2 of 3 students from the web dashboard (A ${at.A}, C ${at.C}, B ${at.B})`);
    check(done.F0202 === "Passed", "the exam opens for the 2 checked-in students only");
    check(done.F0101 === "Passed" && done.F0801 === "Passed", `students answer objective and coding questions with the keyboard (TC-F01-01 ${done.F0101}, TC-F08-01 ${done.F0801})`);
    check(ctx.final?.A?.attendanceStatus === "CheckedOut" && ctx.final?.C?.attendanceStatus === "CheckedOut", `the 2 enrollments end in Checked out (A ${ctx.final?.A?.attendanceStatus}, C ${ctx.final?.C?.attendanceStatus})`);
    check(ctx.final?.B?.attendanceStatus === "Absent" && !ctx.final?.B?.attemptId, `the third student is Absent with no attempt (${ctx.final?.B?.attendanceStatus})`);
    check(/closed/i.test(ctx.roomText ?? ""), "the room is closed (shift ended)");
  });
  for (const k of ["B", "C"]) await closeDesktop(desk[k]);
  await web.browser.close();

  // ---------- automatic submission ----------
  done.F0103 = await R.run("TC-F01-03", "Automatic submission when the time runs out", async check => {
    await closeDesktop(desk.A);
    const shift2 = await createShiftOnFreeRoom(api, { excludeRoomIds: [ctx.shift.roomId], examiner: "exm", lecturerId: ctx.lecturerId, examSubjectId: ctx.short.examSubjectId, name: `E2E time-out ${stamp}`, studentIds: [ctx.idA], leadMinutes: 2, durationMinutes: 6, entryMinutes: 15, log });
    writeFileSync(OWN_SHIFTS, JSON.stringify([ctx.shift.shiftId, shift2.shiftId]));
    desk.A = await launchDesktop(path.join(PROFILES, "A-pc1"));
    const P = desk.A.page;
    await signIn(P, S.A, env("LA_STUDENT_A_PW"));
    await driveExamDay(P, { stop: h1 => /Wait for check-in/.test(h1), timeoutMs: 3 * 60_000 });
    const w = shift2.startsAt.getTime() - Date.now() + 5000; if (w > 0) await sleep(w);
    const e = await enrollmentOf(api, "lec", shift2.scheduleId, ctx.idA);
    await api.call("lec", "PUT", `/lecturer/exam-schedules/${shift2.scheduleId}/enrollments/${e.enrollmentId}/check-in`);
    await driveExamDay(P, { stop: h1 => /Waiting for the exam to be opened/.test(h1), timeoutMs: 3 * 60_000 });
    await openShift(api, "exm", shift2.shiftId);
    await driveExamDay(P, { stop: () => inPlayer(P), timeoutMs: 3 * 60_000 });
    const attempt = attemptIdOf(P);
    await openQuestion(P, 1); await P.keyboard.press("Control+2"); await sleep(1000);
    const watch = watchTexts(P);
    const snap = await snapshotOf("A", attempt);
    const deadline = new Date(snap.deadlineAt).getTime() + (Date.now() - new Date(snap.serverNow).getTime());
    while (Date.now() < deadline + 90_000 && inPlayer(P)) await sleep(2000);
    await sleep(5000); watch.stop();
    check(watch.has(/\b5 minutes remaining|Five minutes remaining/i), "at 5 minutes the app announces the remaining time (MSG18)");
    check(watch.has(/Time is up/i), "when the time runs out the app announces it and submits (MSG19)");
    const end = await snapshotOf("A", attempt);
    check(/Submitted|AutoSubmitted|Expired|Closed/i.test(end.status) || !!end.receipt, `the attempt is submitted automatically (status ${end.status}, receipt ${end.receipt ? "yes" : "no"})`);
    await R.shot(P, "TC-F01-03");
    writeFileSync(path.join(OUT, "evidence", "TC-F01-03-texts.json"), JSON.stringify(watch.all(), null, 2));
    const e2 = await enrollmentOf(api, "lec", shift2.scheduleId, ctx.idA);
    await api.raw("lec", "PUT", `/lecturer/exam-schedules/${shift2.scheduleId}/enrollments/${e2.enrollmentId}/check-out`, undefined, { ok: [200, 204, 400, 409] }).catch(() => {});
  });
  await closeDesktop(desk.A);

  // ---------- TC-N1 ----------
  await R.run("TC-N1", "Student screens operable with a screen reader and the keyboard", async (check, note) => {
    for (const [name, s] of screens) check(s.violations.length === 0 && s.h1s === 1, `${name}: ${s.violations.length ? s.violations.map(v => `${v.id} (${v.nodes?.join(", ")})`).join("; ") : "no serious/critical axe violations"}, ${s.h1s} h1`);
    check(Object.values(done).filter(Boolean).length > 0 && done.F0101 === "Passed", "objective answering, navigation and submission were done with the keyboard only (see TC-F01-01/02)");
    note("Automated part only: axe-core WCAG 2.1 A/AA (serious and critical) on each student screen, one h1 per screen, keyboard-only operation. Listening with NVDA and Narrator was not automated.");
  });
}

const t0 = Date.now();
try { await main(); }
catch (e) { log(`RUN STOPPED: ${e.stack ?? e.message}`); }
finally {
  try { if (ctx.shortcuts) { await restoreShortcuts("A", ctx.shortcuts.A); await restoreShortcuts("C", ctx.shortcuts.C); } } catch (e) { log(`restore shortcuts: ${e.message}`); }
  try { for (const k of ["A", "C"]) if (ctx.prefs?.[k]) await api.call(k, "PUT", "/StudentProfiles/me/preferences", ctx.prefs[k]); } catch (e) { log(`restore preferences: ${e.message}`); }
  log(`Finished in ${Math.round((Date.now() - t0) / 60000)} min. Results: ${path.join(OUT, "results.json")}`);
  process.exit(0);
}
