import { test as base, expect, _electron, type ElectronApplication, type Page } from "@playwright/test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { axSnapshotText } from "./lib/ax";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ELECTRON = path.join(ROOT, "node_modules", "electron", "dist", process.platform === "win32" ? "electron.exe" : "electron");
const RENDERER = "out/renderer/index.html";

export interface A11ySettingsPatch { theme?: "default" | "dark" | "yellow" | "white"; textScale?: number; zoom?: number }

export interface AppFixtures {
  /** The renderer's WebContentsView (the exam page). */
  appPage: Page;
  /** Goes to a hash route ("/desktop-demos/coding-workspace") and waits for it to settle. */
  goto: (route: string) => Promise<void>;
  /** Saves a11y settings the way the app does (localStorage "learnable.a11y") and reloads. */
  setA11y: (patch: A11ySettingsPatch) => Promise<void>;
}

export interface WorkerFixtures {
  electronApp: ElectronApplication;
}

export const test = base.extend<AppFixtures, WorkerFixtures>({
  electronApp: [async ({}, use) => {
    // Own profile: gets past requestSingleInstanceLock (a dev copy may be open) and never touches real secure storage.
    const userData = mkdtempSync(path.join(tmpdir(), "learnable-a11y-"));
    const app = await _electron.launch({
      executablePath: ELECTRON,
      args: [ROOT, `--user-data-dir=${userData}`],
      cwd: ROOT,
      env: { ...process.env, LEARNABLE_DEBUG_NO_INPUT_HOOK: "1" },
      timeout: 60_000,
    });
    await use(app);
    await app.close().catch(() => undefined);
    rmSync(userData, { recursive: true, force: true });
  }, { scope: "worker" }],

  appPage: async ({ electronApp }, use, testInfo) => {
    const page = await findPage(electronApp, p => p.url().includes(RENDERER));
    await page.waitForLoadState("domcontentloaded");
    // Start every test from defaults.
    const hadSettings = await page.evaluate(() => {
      const had = localStorage.getItem("learnable.a11y") !== null;
      localStorage.removeItem("learnable.a11y");
      return had;
    });
    // A previous test changed theme or text size: reload so the app picks the defaults up again.
    if (hadSettings) { await page.reload(); await page.waitForLoadState("domcontentloaded"); }
    await page.emulateMedia({ forcedColors: "none" });
    await use(page);
    if (testInfo.status !== testInfo.expectedStatus) {
      await testInfo.attach("screenshot", { body: await page.screenshot(), contentType: "image/png" }).catch(() => undefined);
      await testInfo.attach("ax-tree.txt", { body: await axSnapshotText(page).catch(e => `AX snapshot failed: ${e}`), contentType: "text/plain" });
      await testInfo.attach("focused.txt", { body: await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 500) ?? "none"), contentType: "text/plain" }).catch(() => undefined);
    }
  },

  goto: async ({ appPage }, use) => {
    await use(async (route: string) => {
      // The exam-day state machine keeps retrying the (unreachable) backend and can redirect to its own
      // step (/dang-nhap) right after we navigate. Retry until the route holds for a moment.
      for (let attempt = 1; ; attempt++) {
        await appPage.evaluate(r => { location.hash = `#${r}`; }, route);
        // Lazy screens and the route announcer settle within a few frames.
        await appPage.waitForTimeout(600);
        if (await appPage.evaluate(r => location.hash === `#${r}`, route)) return;
        if (attempt === 4) throw new Error(`route ${route} did not hold; app is on ${await appPage.evaluate(() => location.hash)}`);
      }
    });
  },

  setA11y: async ({ appPage }, use) => {
    await use(async (patch: A11ySettingsPatch) => {
      await appPage.evaluate(p => {
        const saved = JSON.parse(localStorage.getItem("learnable.a11y") ?? "null") ?? { state: {}, version: 3 };
        localStorage.setItem("learnable.a11y", JSON.stringify({ ...saved, state: { ...saved.state, ...p } }));
      }, patch);
      await appPage.reload();
      await appPage.waitForLoadState("domcontentloaded");
      await appPage.waitForTimeout(600);
    });
  },
});

export { expect };

async function findPage(app: ElectronApplication, match: (p: Page) => boolean): Promise<Page> {
  const found = app.windows().find(match);
  if (found) return found;
  return app.waitForEvent("window", { predicate: match, timeout: 30_000 });
}

/** Every web contents in the app window: page view, title bar, and any resource views. */
export function views(app: ElectronApplication): Page[] {
  return app.windows();
}

/** The native window title (what NVDA announces for the window). */
export async function windowTitle(app: ElectronApplication): Promise<string> {
  return app.evaluate(({ BaseWindow }) => BaseWindow.getAllWindows()[0]?.getTitle() ?? "");
}
