// Screen-reader & accessibility E2E runner for LearnAble Desktop.
// Reuses the Playwright Electron harness in e2e/lib/desktop.mjs and the mock backend.
//
// Usage:
//   node e2e/sr-check.mjs            # Playwright + aria-live / speechSynthesis spy + axe
//   node e2e/sr-check.mjs --nvda     # Also attach to real NVDA via @guidepup/guidepup (Windows desktop session)

import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  ROOT,
  launchDesktop,
  h1Text,
  axeScreen,
  driveExamDay,
} from "./lib/desktop.mjs";
import {
  installSpeechSpy,
  getSpeechEvents,
  clearSpeechEvents,
  findDuplicates,
  describeFocus,
} from "./lib/speech.mjs";

const USE_NVDA = process.argv.includes("--nvda");
const MOCK_PORT = Number(process.env.MOCK_API_PORT || 4000);
const MOCK_URL = `http://127.0.0.1:${MOCK_PORT}`;
const OUT_DIR = path.join(import.meta.dirname, "results-sr");
const PROFILE_DIR = path.join(OUT_DIR, "profile");

async function isMockUp() {
  try {
    const res = await fetch(`${MOCK_URL}/health`, { signal: AbortSignal.timeout(1500) });
    return res.ok;
  } catch {
    return false;
  }
}

async function ensureMockBackend() {
  if (await isMockUp()) {
    return { child: null, started: false };
  }
  const serverPath = path.join(ROOT, "fixtures/backend-mock/server.mjs");
  const child = spawn(process.execPath, [serverPath], {
    cwd: ROOT,
    env: { ...process.env, MOCK_API_PORT: String(MOCK_PORT), MOCK_FLOW: "open" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  for (let i = 0; i < 40; i++) {
    if (await isMockUp()) return { child, started: true };
    await new Promise((r) => setTimeout(r, 250));
  }
  child.kill();
  throw new Error(`Mock backend failed to start on ${MOCK_URL}`);
}

async function tryStartNvda() {
  if (!USE_NVDA) return null;
  try {
    const mod = await import("@guidepup/guidepup");
    const nvda = mod.nvda;
    if (!nvda) throw new Error("guidepup did not export nvda");
    await nvda.start();
    return nvda;
  } catch (err) {
    console.warn(`[nvda] Unavailable, continuing with spy-only mode: ${err.message}`);
    return null;
  }
}

function toMarkdown(report) {
  const lines = [
    `# Screen-Reader E2E Report`,
    ``,
    `- **Generated:** ${report.generatedAt}`,
    `- **Mode:** ${report.nvdaEnabled ? "Playwright spy + real NVDA (Guidepup)" : "Playwright spy (aria-live + speechSynthesis)"}`,
    `- **Mock backend:** ${report.mockUrl}`,
    ``,
  ];
  for (const step of report.steps) {
    lines.push(`## ${step.name}`);
    lines.push(`- **Screen:** ${step.h1 || "(no h1)"}`);
    lines.push(`- **Announcements captured:** ${step.events.length}`);
    if (step.duplicates.length) {
      lines.push(`- **Duplicate phrases:** ${step.duplicates.map((d) => `"${d.text}" (×${d.count})`).join(", ")}`);
    } else {
      lines.push(`- **Duplicate phrases:** None`);
    }
    if (step.axeViolations?.length) {
      lines.push(`- **axe serious/critical:** ${step.axeViolations.map((v) => `${v.id} (${v.impact})`).join(", ")}`);
    } else if (step.axeViolations) {
      lines.push(`- **axe serious/critical:** None`);
    }
    if (step.focusTrail?.length) {
      lines.push(`- **Focus trail:**`);
      for (const f of step.focusTrail) {
        lines.push(`  - \`${f.tag}${f.role ? `[role=${f.role}]` : ""}\`: ${f.name || "(empty accessible name)"}`);
      }
    }
    if (step.events.length) {
      lines.push(`- **Spoken / live-region log:**`);
      for (const e of step.events) {
        const meta = e.politeness ? ` [${e.politeness}]` : e.lang ? ` [lang=${e.lang}]` : "";
        lines.push(`  - \`${e.source}\`${meta}: ${e.text}`);
      }
    }
    if (step.nvdaPhrases?.length) {
      lines.push(`- **NVDA spoken phrase log:**`);
      for (const p of step.nvdaPhrases) {
        lines.push(`  - ${p}`);
      }
    }
    lines.push(``);
  }
  return lines.join("\n");
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  process.env.LEARNABLE_DEBUG_NO_INPUT_HOOK = "1";

  const mock = await ensureMockBackend();
  const nvda = await tryStartNvda();
  let app = null;

  const report = {
    generatedAt: new Date().toISOString(),
    nvdaEnabled: Boolean(nvda),
    mockUrl: MOCK_URL,
    steps: [],
  };

  try {
    const launched = await launchDesktop(PROFILE_DIR, {
      log: () => {},
    });
    app = launched.app;
    const page = launched.page;

    await installSpeechSpy(page);
    await page.reload({ waitUntil: "domcontentloaded" });

    const captureStep = async (name, fn) => {
      await clearSpeechEvents(page);
      if (nvda) {
        try { await nvda.clearSpokenPhraseLog(); } catch { /* ignore */ }
      }
      const focusTrail = [];
      await fn({ focusTrail });
      await page.waitForTimeout(nvda ? 1200 : 600);
      const events = await getSpeechEvents(page);
      const h1 = await h1Text(page);
      const axeViolations = await axeScreen(page).catch(() => null);
      let nvdaPhrases = [];
      if (nvda) {
        try { nvdaPhrases = await nvda.spokenPhraseLog(); } catch { /* ignore */ }
      }
      const step = {
        name,
        h1,
        events,
        duplicates: findDuplicates(events),
        axeViolations,
        focusTrail,
        nvdaPhrases,
      };
      report.steps.push(step);
      console.log(
        `[sr] ${name} | h1="${h1}" | events=${events.length} | dups=${step.duplicates.length} | axe=${axeViolations ? axeViolations.length : "err"}${nvda ? ` | nvda=${nvdaPhrases.length}` : ""}`,
      );
    };

    // Wait for Welcome / Sign-in and give the Electron window OS focus so NVDA reads it
    await page.locator("h1").first().waitFor({ timeout: 30_000 });
    await page.bringToFront();
    await page.waitForTimeout(1500);

    await captureStep("Initial screen & tab focus", async ({ focusTrail }) => {
      const go = page.getByRole("link", { name: /Continue to take an exam/ });
      if (await go.isVisible().catch(() => false)) {
        await go.click();
        await page.locator("h1", { hasText: /Sign in/i }).waitFor({ timeout: 15_000 }).catch(() => {});
        await page.waitForTimeout(800);
      }
      if (nvda) {
        try {
          await nvda.next();
          await page.waitForTimeout(500);
        } catch { /* fallback to Playwright keyboard below */ }
      }
      for (let i = 0; i < 4; i++) {
        await page.keyboard.press("Tab");
        await page.waitForTimeout(400);
        focusTrail.push(await describeFocus(page));
      }
    });

    // Invalid password announcement check
    await captureStep("Sign-in invalid password", async () => {
      const codeBox = page.getByRole("textbox", { name: "Student code" });
      if (await codeBox.isVisible().catch(() => false)) {
        await codeBox.fill("SE1234");
        await page.getByRole("textbox", { name: "Password" }).fill("wrong-pass");
        await page.getByRole("button", { name: /^Sign in/ }).click();
        await page.waitForTimeout(2000);
      }
    });

    // Valid sign-in & exam-day transition check (stops at Confirm exam, Device check, or Waiting/Rules)
    await captureStep("Sign-in valid & confirm exam", async () => {
      const codeBox = page.getByRole("textbox", { name: "Student code" });
      if (await codeBox.isVisible().catch(() => false)) {
        await codeBox.fill("SE1234");
        await page.getByRole("textbox", { name: "Password" }).fill("123");
        await page.getByRole("button", { name: /^Sign in/ }).click();
        await page.waitForTimeout(2000);
      }
      await driveExamDay(page, {
        enter: true,
        timeoutMs: 30_000,
        stop: async (h1) =>
          /Is this your exam|Check your camera|What this exam records|Review the exam rules/.test(h1),
      }).catch(() => {});
    });

    // Continue through exam day into the player
    await captureStep("Reach exam player", async () => {
      await driveExamDay(page, {
        enter: true,
        timeoutMs: 45_000,
        stop: async () => /#\/thi\//.test(page.url()),
      }).catch(() => {});
      await page.waitForTimeout(1500);
    });

    // Player: keyboard focus, option selection, and clear answer
    if (/#\/thi\//.test(page.url())) {
      await captureStep("Player question 1 & select option A", async ({ focusTrail }) => {
        const optionA = page.getByRole("radio", { name: /Keyboard/i }).or(
          page.getByRole("button", { name: /Keyboard/i }),
        ).first();
        if (await optionA.isVisible().catch(() => false)) {
          await optionA.focus();
          focusTrail.push(await describeFocus(page));
          await page.keyboard.press("Space");
          await page.waitForTimeout(800);
          focusTrail.push(await describeFocus(page));
        } else {
          for (let i = 0; i < 4; i++) {
            await page.keyboard.press("Tab");
            await page.waitForTimeout(150);
            focusTrail.push(await describeFocus(page));
          }
        }
      });

      await captureStep("Player clear / reset answer", async ({ focusTrail }) => {
        const clearBtn = page.getByRole("button", { name: /Clear answer|Reset answer/i }).first();
        if (await clearBtn.isVisible().catch(() => false)) {
          await clearBtn.focus();
          focusTrail.push(await describeFocus(page));
          await clearBtn.click();
          await page.waitForTimeout(1000);
        }
      });
    }

    writeFileSync(path.join(OUT_DIR, "report.json"), JSON.stringify(report, null, 2));
    writeFileSync(path.join(OUT_DIR, "report.md"), toMarkdown(report));
    console.log(`\nReport written to:\n  ${path.join(OUT_DIR, "report.json")}\n  ${path.join(OUT_DIR, "report.md")}`);
  } finally {
    if (app) await app.close().catch(() => {});
    if (nvda) await nvda.stop().catch(() => {});
    if (mock.started && mock.child) mock.child.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
