import { execFile } from "node:child_process";
import type { PhysicalTopology } from "./observer";

type Run = (file: string, args: string[], timeoutMs: number) => Promise<string>;
const run: Run = (file, args, timeoutMs) => new Promise((resolve, reject) => {
  execFile(file, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 64 * 1024 }, (error, stdout) => error ? reject(error) : resolve(stdout));
});
const script = "(Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorBasicDisplayParams | Where-Object { $_.Active }).Count";

/**
 * Best-effort physical output count from Windows monitor inventory (active monitors, including mirrored ones that
 * share one logical display). Coverage is deliberately reported incomplete: wireless and virtual outputs are not
 * known to appear here, so one reported output is evidence, not proof. Any failure is unknown, never a pass.
 */
export function createWindowsTopology(options: { platform?: string; exec?: Run } = {}) {
  const exec = options.exec ?? run;
  return async (): Promise<PhysicalTopology | undefined> => {
    if ((options.platform ?? process.platform) !== "win32") return undefined;
    try {
      const out = (await exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], 4000)).trim();
      if (!/^\d{1,3}$/.test(out)) return undefined;
      return { outputs: Number(out), complete: false };
    } catch { return undefined; }
  };
}
