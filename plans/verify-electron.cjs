// Reviewer-only runtime probe. Launch with Electron, never plain Node.
// Arguments: worktree directory, mode (write|read), separate profile directory.
const { app, ipcMain } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");

const [checkout, mode, profile] = process.argv.slice(2);
if (!checkout || !["write", "read"].includes(mode) || !profile) {
  throw new Error("Expected checkout, write|read, and isolated profile arguments.");
}
const output = path.join(checkout, "out", "review-electron");
fs.mkdirSync(profile, { recursive: true });
fs.mkdirSync(output, { recursive: true });
app.setName("LearnAble Package Review");
app.setPath("userData", profile);
const checks = [];
let completed = false;
function finish(error) {
  if (completed) return;
  completed = true;
  clearTimeout(deadline);
  fs.writeFileSync(path.join(output, `${mode}.json`), JSON.stringify({
    mode, status: error ? "FAIL" : "PASS", checks,
    error: error ? String(error.message || error) : undefined,
  }, null, 2));
  app.exit(error ? 1 : 0);
}
const deadline = setTimeout(() => finish(new Error("Runtime probe timed out.")), 25000);
process.on("uncaughtException", finish);
process.on("unhandledRejection", finish);

app.on("browser-window-created", (_event, window) => {
  window.webContents.on("preload-error", (_event, preloadPath, error) => {
    checks.push(`preload error at ${preloadPath}: ${error.message}`);
  });
  window.webContents.once("did-finish-load", async () => {
    try {
      const prefs = window.webContents.getLastWebPreferences();
      assert.equal(prefs.contextIsolation, true);
      assert.equal(prefs.nodeIntegration, false);
      assert.equal(prefs.sandbox, true);
      checks.push("isolated renderer security preferences retained");
      const surface = await window.webContents.executeJavaScript(`({
        methods: Object.keys(window.learnable || {}).sort(),
        node: typeof require,
        url: location.href
      })`);
      assert.deepEqual(surface.methods, ["clearToken", "examStarted", "examSubmitted", "readToken", "reportCameraState", "writeToken"]);
      assert.equal(surface.node, "undefined");
      assert.ok(surface.url.startsWith("file://"));
      checks.push("built file renderer loads bundled preload and named bridge");
      const heading = await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
        const stopAt = Date.now() + 5000;
        const inspect = () => {
          const title = document.querySelector('main h1')?.textContent?.trim();
          if (title) return resolve(title);
          if (Date.now() > stopAt) return reject(new Error('Renderer did not mount a heading.'));
          setTimeout(inspect, 50);
        };
        inspect();
      })`);
      assert.equal(heading, "Sign in");
      checks.push("React sign-in screen mounts after secure auth initialization");
      if (mode === "write") {
        assert.equal(await window.webContents.executeJavaScript("window.learnable.readToken()"), null);
        await window.webContents.executeJavaScript('window.learnable.writeToken("synthetic-package-review-value")');
        assert.equal(await window.webContents.executeJavaScript("window.learnable.readToken()"), "synthetic-package-review-value");
        const ciphertext = fs.readFileSync(path.join(profile, "auth-token.enc"));
        assert.ok(!ciphertext.includes(Buffer.from("synthetic-package-review-value")));
        checks.push("actual Windows safeStorage writes ciphertext and reads it through IPC");
      } else {
        assert.equal(await window.webContents.executeJavaScript("window.learnable.readToken()"), "synthetic-package-review-value");
        checks.push("encrypted token survives an Electron process restart");
        await window.webContents.executeJavaScript("window.learnable.clearToken()");
        assert.equal(await window.webContents.executeJavaScript("window.learnable.readToken()"), null);
        assert.equal(fs.existsSync(path.join(profile, "auth-token.enc")), false);
        checks.push("clear removes encrypted token and returns signed-out state");
        const baselineCloseListeners = window.listenerCount("close");
        const started = new Promise((resolve) => ipcMain.once("exam:started", resolve));
        await window.webContents.executeJavaScript("window.learnable.examStarted()");
        await started;
        window.close();
        assert.equal(window.isDestroyed(), false);
        checks.push("active exam prevents BrowserWindow close");
        const submitted = new Promise((resolve) => ipcMain.once("exam:submitted", resolve));
        await window.webContents.executeJavaScript("window.learnable.examSubmitted()");
        await submitted;
        assert.equal(window.listenerCount("close"), baselineCloseListeners);
        window.once("closed", () => {
          checks.push("submission releases close protection and permits window close");
          finish();
        });
        window.close();
        return;
      }
      finish();
    } catch (error) { finish(error); }
  });
});

import(pathToFileURL(path.join(checkout, "out", "main", "index.js")).href).catch(finish);
