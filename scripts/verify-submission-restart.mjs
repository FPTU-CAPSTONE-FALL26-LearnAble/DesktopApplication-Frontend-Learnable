import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import electron from "electron";
import { resolveConfig } from "electron-vite";
import { build, createServer } from "vite";

assert.equal(process.platform, "win32");
process.env.VITE_POLICY_FIXTURE = "true";
process.env.VITE_API_BASE_URL = "http://127.0.0.1:4000/api/v1";
process.env.VITE_DEV_HTTP_API_HOSTS = "127.0.0.1:4000";
process.env.VITE_DEV_SCHEDULE_PROFILE = "demo";
process.env.VITE_AGENTATION = "false";
process.env.VITE_DEV_NAV = "false";
delete process.env.ELECTRON_RUN_AS_NODE;
const { config } = await resolveConfig({}, "serve", "development");
await build(config.main);
await build(config.preload);
const renderer = await createServer({ ...config.renderer, server: { host: "localhost", port: 5173, strictPort: true } });
const profile = await mkdtemp(path.resolve("out/submission-restart-"));
const fixture = spawn(process.execPath, ["fixtures/policy-service/server.mjs"], {
  windowsHide: true, stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, POLICY_FIXTURE_PORT: "4319" },
});
const mockBackend = spawn(process.execPath, ["fixtures/backend-mock/server.mjs"], {
  windowsHide: true, stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, MOCK_API_PORT: "4000", MOCK_FLOW: "open" },
});

async function until(check, description) {
  const end = Date.now() + 20_000;
  do {
    try {
      const result = await check();
      if (result) return result;
    } catch (error) {
      if (!/Execution context was destroyed|Cannot find context/.test(error.message)) throw error;
    }
    await delay(125);
  } while (Date.now() < end);
  throw new Error("Timed out waiting for " + description);
}
let ownedApp;
let debug;
async function launch() {
  const url = "http://localhost:5173";
  const app = spawn(electron, [".", "--user-data-dir=" + profile, "--remote-debugging-port=0"], {
    windowsHide: true, stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, ELECTRON_RENDERER_URL: url },
  });
  ownedApp = app;
  let endpoint, stderr = "";
  app.stderr.on("data", chunk => {
    stderr = (stderr + chunk).slice(-4000);
    endpoint ??= stderr.match(/DevTools listening on ws:\/\/(127\.0\.0\.1:\d+)/)?.[1];
  });
  await until(() => endpoint, "owned Electron debugger");
  const page = await until(async () => {
    const targets = await fetch("http://" + endpoint + "/json/list").then(response => response.json());
    return targets.find(target => target.type === "page" && target.url.startsWith(url));
  }, "app renderer");
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  debug = socket;
  await once(socket, "open");
  let nextId = 0;
  const evaluate = expression => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timeout = setTimeout(() => { socket.removeEventListener("message", receive); reject(new Error("Evaluation timed out")); }, 5000);
    function receive(event) {
      const message = JSON.parse(event.data);
      if (message.id !== id) return;
      clearTimeout(timeout);
      socket.removeEventListener("message", receive);
      if (message.error || message.result.exceptionDetails) reject(new Error(JSON.stringify(message)));
      else resolve(message.result.result.value);
    }
    socket.addEventListener("message", receive);
    socket.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, returnByValue: true, awaitPromise: true } }));
  });
  return evaluate;
}
async function stop() {
  debug?.close();
  if (ownedApp && ownedApp.exitCode === null && ownedApp.signalCode === null) {
    const exited = once(ownedApp, "exit");
    ownedApp.kill();
    await exited;
  }
}
async function click(run, label) {
  await until(() => run(`(() => {
    const button = [...document.querySelectorAll("button")].find(node => (node.getAttribute("aria-label") ?? node.textContent.trim()) === ${JSON.stringify(label)} && !node.disabled);
    if (!button) return false;
    button.click();
    return true;
  })()`), label);
}
const player = run => until(() => run('document.body.textContent.includes("Protected development exam")'), "exam player");
async function enter(run, first, beforeEntry) {
  const startup = await until(() => run('document.querySelector("aside a") ? "app" : document.querySelector("h1")?.textContent'), "app startup");
  if (startup === "Unable to initialize secure sign-in") await click(run, "Clear saved sign-in");
  await until(() => run('Boolean(document.querySelector("aside a"))'), "mounted app");
  const preflight = () => until(() => run(`(() => {
    if (!location.hash.startsWith("#/preflight")) {
      location.hash = "#/preflight";
      return false;
    }
    if (document.querySelector("#exam-policy-scope")) return "scope";
    return document.querySelector("main h1")?.textContent === "Sign in before policy review" ? "sign-in" : false;
  })()`), "signed pre-flight");
  if (await preflight() === "sign-in") {
    await run("location.hash = '#/dang-nhap'");
    await until(() => run('Boolean(document.querySelector("form#signin"))'), "sign-in form");
    await run(`(() => {
      for (const [id, value] of [["email", "restart@example.test"], ["password", "demo-password"]]) {
        const input = document.getElementById(id);
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      document.querySelector("form#signin").requestSubmit();
    })()`);
    await until(() => run('location.hash === "#/xac-nhan-ca-thi"'), "mock sign-in");
    assert.equal(await preflight(), "scope");
  }
  if (first) {
    await run(`(() => {
      const input = document.querySelector("#exam-policy-scope");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "restart-acceptance");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
  }
  await click(run, "Retrieve signed policy and check readiness");
  await until(async () => {
    const status = await run('document.querySelector("main [role=status]")?.textContent');
    if (status?.includes("failed")) throw new Error(status);
    return run('Boolean(document.querySelector("main input[type=checkbox]"))');
  }, "verified policy");
  await run('document.querySelector("main input[type=checkbox]").click()');
  await beforeEntry?.(run);
  await click(run, "Enter protected exam");
  await player(run);
  return run("window.learnable.lockdown.getState()");
}
try {
  await Promise.race([once(fixture.stdout, "data"), once(fixture, "exit").then(() => { throw new Error("Development fixture failed to start"); })]);
  await Promise.race([once(mockBackend.stdout, "data"), once(mockBackend, "exit").then(() => { throw new Error("Development mock backend failed to start"); })]);
  await renderer.listen();
  let run = await launch();
  const first = await enter(run, true);
  assert.equal(first.phase, "Active");
  await click(run, "Next");
  // Stall the ordinary save at the network boundary after the real queue writes IndexedDB.
  await run(`{
    const fetcher = window.fetch.bind(window);
    window.fetch = (url, options) => {
      if (options?.method === "PUT" && String(url).endsWith("/answers")) {
        window.stalledSave = true;
        return new Promise(() => {});
      }
      if (window.stalledSave && String(url).includes("/exam-sessions/") && /^[a-f0-9-]{36}$/.test(String(url).split("/").at(-1))) window.intentReconciled = true;
      return fetcher(url, options);
    };
  }`);
  await until(() => run('Boolean(document.querySelector("input[type=radio]:enabled") || document.querySelector("[role=radio]:not([aria-disabled=true])"))'), "editable answer");
  await run('document.querySelectorAll("[role=radio],input[type=radio]")[1].click()');
  await until(() => run("window.stalledSave === true"), "durable answer awaiting network");
  await click(run, "Review");
  await click(run, "Go to submission page");
  await click(run, "Submit attempt");
  await until(() => run("window.intentReconciled === true"), "submission intent committed before network");
  assert.equal((await run("window.learnable.lockdown.getState()")).phase, "Active");
  await stop();
  await delay(2200);

  run = await launch();
  const recovered = await enter(run, false, run => run(`{
    const fetcher = window.fetch.bind(window);
    const gate = new Promise(resolve => { window.finishRecoveredSave = resolve; });
    window.fetch = async (url, options) => {
      if (options?.method === "PUT" && String(url).endsWith("/answers")) {
        window.recoveredSave = true;
        await gate;
      }
      if (options?.method === "POST" && String(url).endsWith("/submit")) {
        window.submissions = (window.submissions ?? 0) + 1;
        await fetcher(url, options);
        throw new TypeError("Lost response after acceptance");
      }
      return fetcher(url, options);
    };
  }`));
  assert.equal(recovered.phase, "Active");
  for (const key of ["attemptId", "sessionId", "deadline"]) assert.equal(recovered.admission[key], first.admission[key]);
  assert.notEqual(recovered.lockdownId, first.lockdownId);
  await until(() => run("window.recoveredSave === true"), "pending answer replay");
  await click(run, "Question 1 Answered");
  await until(() => run('Boolean(document.querySelectorAll("[role=radio],input[type=radio]")[1]?.matches("[aria-checked=true],:checked"))'), "recovered local answer");
  assert.equal(await run('document.querySelectorAll("[role=radio],input[type=radio]")[1].matches(":disabled,[aria-disabled=true]")'), true);
  assert.equal(await run("window.submissions ?? 0"), 0);
  await run("window.finishRecoveredSave()");
  await until(() => run('document.body.textContent.includes("Signed submission verified.")'), "verified release after lost response");
  assert.equal(await run("window.submissions"), 1);
  assert.equal((await run("window.learnable.lockdown.getState()")).reason, "verified-submission");

  await stop();
  await delay(1000);
  run = await launch();
  const terminal = await enter(run, false);
  assert.equal(terminal.admission.attemptId, first.admission.attemptId);
  assert.equal(terminal.admission.deadline, first.admission.deadline);
  assert.equal(terminal.canAnswer, false);
  await until(() => run('document.body.textContent.includes("Signed submission verified.")'), "verified terminal recovery");
  console.log("Windows Electron restart passed: durable pending answer and submission intent, original attempt and deadline, one submission POST, signed release and terminal recovery.");
} finally {
  await stop();
  fixture.kill();
  mockBackend.kill();
  await renderer.close();
}
