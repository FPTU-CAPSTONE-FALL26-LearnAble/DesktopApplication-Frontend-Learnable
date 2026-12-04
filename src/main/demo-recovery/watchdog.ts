import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { uptime } from "node:os";
import { app, type WebContents } from "electron";
import type { Watchdog } from "./coordinator";

// Same value as PRODUCTION_LEASE_MAX_MS in ./lease; kept local so the standalone acceptance host can transpile this file alone.
const LEASE_MAX_MS = 21_600_000;

/** Private inherited pipes and per-launch authentication; never exposed to web content. */
export function launchWatchdog(contents: WebContents, failed: () => void, expired: () => void, deadline = Math.floor(uptime() * 1000) + LEASE_MAX_MS, leaseMs = LEASE_MAX_MS): Promise<Watchdog> {
  return new Promise((resolve, reject) => {
    const executable = app.isPackaged
      ? path.join(process.resourcesPath, "watchdog/LearnAble.DemoWatchdog.exe")
      : path.join(app.getAppPath(), "out/watchdog/LearnAble.DemoWatchdog.exe");
    const child = spawn(executable, [], { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
    const secret = randomBytes(32).toString("hex");
    const rendererPid = contents.getOSProcessId();
    let ready = false, released = false, buffer = "", sequence = 0, probing = false;
    const timeout = setTimeout(() => { stop(); reject(new Error("Watchdog unavailable")); }, 3000);
    const heartbeat = setInterval(() => {
      if (!ready || released || probing) return;
      if (contents.isDestroyed() || contents.getOSProcessId() !== rendererPid) { failed(); return; }
      probing = true;
      // A fresh round trip must finish; a live main loop alone is never healthy.
      void contents.executeJavaScript("void 0").then(() => {
        if (!released) child.stdin.write(`HEALTH ${secret} ${++sequence}\n`);
      }).catch(() => { failed(); }).finally(() => { probing = false; });
    }, 1000);
    function stop() {
      if (released) return;
      released = true;
      clearTimeout(timeout); clearInterval(heartbeat);
      // RELEASE is bounded and asynchronous; no wait for process exit.
      if (child.stdin.writable) child.stdin.end(`RELEASE ${secret} 0\n`);
    }
    child.stdin.on("error", () => { if (!released) failed(); });
    child.on("error", () => { stop(); reject(new Error("Watchdog unavailable")); if (ready) failed(); });
    child.on("exit", () => { const expected = released; stop(); if (!expected) { if (ready) failed(); else reject(new Error("Watchdog unavailable")); } });
    child.stdout.on("data", (data: Buffer) => {
      buffer += data.toString("ascii");
      if (buffer.length > 256) { stop(); failed(); reject(new Error("Invalid watchdog status")); return; }
      let newline: number;
      while ((newline = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, newline).trim(); buffer = buffer.slice(newline + 1);
        if (!ready && !released && line === `READY ${secret}`) {
          ready = true; clearTimeout(timeout); resolve({ release: stop });
        } else if (line === "EXPIRED") expired();
        else if (line === "UNHEALTHY" || line === "CHANNEL_LOST") failed();
        else { stop(); failed(); reject(new Error("Invalid watchdog status")); }
      }
    });
    child.stdin.write(`ARM ${secret} ${process.pid} ${rendererPid} ${Math.floor(deadline)} ${Math.floor(leaseMs)}\n`);
  });
}
