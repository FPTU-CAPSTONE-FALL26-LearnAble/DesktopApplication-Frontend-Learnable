/** Theme and text-size variants (audit plan §0): contrast and reflow only show up in a real renderer. */
import { mkdirSync, writeFileSync } from "node:fs";
import { test, expect } from "../fixtures";
import { formatAxe, isBlocking, runAxe } from "../lib/axe";

const SCREENS = [
  { id: "sign-in", route: "/dang-nhap" },
  { id: "assessment-player", route: "/desktop-demos/assessment-player" },
  { id: "coding-workspace", route: "/desktop-demos/coding-workspace" },
];

const VARIANTS = [
  { id: "dark", a11y: { theme: "dark" } },
  { id: "yellow", a11y: { theme: "yellow" } },
  { id: "white", a11y: { theme: "white" } },
  { id: "text-200", a11y: { textScale: 200 } },
  { id: "forced-colors", a11y: {}, forcedColors: true },
] as const;

for (const variant of VARIANTS) {
  for (const screen of SCREENS) {
    test(`${screen.id} in ${variant.id}`, async ({ appPage, goto, setA11y }, testInfo) => {
      await goto(screen.route);
      await setA11y(variant.a11y);
      if ("forcedColors" in variant) await appPage.emulateMedia({ forcedColors: "active" });
      const findings = await runAxe(appPage);
      await testInfo.attach("axe.txt", { body: formatAxe(findings), contentType: "text/plain" });
      mkdirSync("audit-output/variants", { recursive: true });
      writeFileSync(`audit-output/variants/${screen.id}.${variant.id}.axe.txt`, formatAxe(findings));
      await appPage.screenshot({ path: `audit-output/variants/${screen.id}.${variant.id}.png` });
      expect.soft(findings.filter(isBlocking).map(f => `${f.impact} ${f.id} ×${f.nodes.length}`)).toEqual([]);
      // Nothing may need horizontal scrolling at 200% text (WCAG 1.4.4 / 1.4.10).
      const overflow = await appPage.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect.soft(overflow, "horizontal overflow in px").toBeLessThanOrEqual(1);
      if ("forcedColors" in variant) await appPage.emulateMedia({ forcedColors: "none" });
    });
  }
}
