// Records everything NVDA says. Guidepup's own phrase log only holds speech caused by Guidepup's key presses, so what
// the app announces by itself (live regions, moved focus) is missing from it. This listens on the same local relay.
import { connect } from "node:tls";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const lib = path.join(path.dirname(require.resolve("@guidepup/guidepup/package.json")), "lib/windows/NVDA");

/** Call after `nvda.start()`. `take()` returns the phrases since the last call. */
export async function listenToNvda() {
  const { NVDA_PORT, NVDA_HOST } = require(path.join(lib, "constants.js"));
  const exe = require(path.join(lib, "getGuidepupNVDAInstallationPath.js")).getGuidepupNVDAInstallationPath();
  const config = path.join(path.dirname(exe), "userConfig");
  const ca = [path.join(config, "remoteAccess/localRelay/NvdaRemoteRelay.pem"), path.join(config, "addons/remote/globalPlugins/remoteClient/server.pem")].find(existsSync);
  let phrases = [], buffer = "";
  const socket = await new Promise((resolve, reject) => {
    const s = connect(NVDA_PORT, NVDA_HOST, { ca: [readFileSync(ca)], checkServerIdentity: () => undefined });
    s.setEncoding("utf8");
    s.once("error", reject);
    s.on("data", data => {
      const lines = (buffer + data).split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        let m; try { m = JSON.parse(line); } catch { continue; }
        if (m.type === "channel_joined") resolve(s);
        if (m.type !== "speak") continue;
        const said = m.sequence.filter(p => typeof p === "string").map(p => p.trim()).filter(Boolean).join(", ");
        if (said) phrases.push(said);
      }
    });
    s.once("secureConnect", () => {
      s.write(JSON.stringify({ type: "protocol_version", version: 2 }) + "\n");
      s.write(JSON.stringify({ type: "join", connection_type: "master", channel: "guidepup" }) + "\n");
    });
  });
  socket.on("error", () => {});
  return { take() { const p = phrases; phrases = []; return p; }, close: () => socket.destroy() };
}
