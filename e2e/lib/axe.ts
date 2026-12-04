import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const AXE_SOURCE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

export interface AxeFinding {
  id: string;
  impact: string | null;
  help: string;
  helpUrl: string;
  wcag: string[];
  nodes: { target: string; html: string; summary: string }[];
}

export interface AxeOptions {
  /** Rule ids to switch off, each with the reason (kept next to the call so it is reviewed). */
  disable?: Record<string, string>;
  /** CSS selector to scan instead of the whole document. */
  include?: string;
}

/**
 * Runs axe-core inside the page. Injected with evaluate, which the page's CSP allows
 * (addScriptTag would be blocked by script-src).
 */
export async function runAxe(page: Page, options: AxeOptions = {}): Promise<AxeFinding[]> {
  if (!(await page.evaluate(() => "axe" in window))) await page.evaluate(AXE_SOURCE);
  const rules = Object.fromEntries(Object.keys(options.disable ?? {}).map(id => [id, { enabled: false }]));
  return withoutReviewed(await page.evaluate(async ({ tags, rules, include }) => {
    const axe = (window as unknown as { axe: any }).axe;
    const result = await axe.run(include ? { include: [include] } : document, { runOnly: { type: "tag", values: tags }, rules, resultTypes: ["violations"] });
    return result.violations.map((v: any) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      helpUrl: v.helpUrl,
      wcag: v.tags.filter((t: string) => /^wcag\d/.test(t)),
      nodes: v.nodes.map((n: any) => ({ target: n.target.join(" "), html: n.html.slice(0, 300), summary: (n.failureSummary ?? "").replace(/\s+/g, " ").slice(0, 300) })),
    }));
  }, { tags: TAGS, rules, include: options.include }));
}

/**
 * Findings checked by hand and judged false positives. Each one says why; re-check when axe or the component changes.
 */
const REVIEWED_FALSE_POSITIVES: { rule: string; target: RegExp; reason: string }[] = [
  {
    rule: "scrollable-region-focusable",
    target: /\.cm-scroller/,
    reason: "CodeMirror's scroller holds the focusable .cm-content textbox; moving the caret scrolls it (keyboard flow F7 checks the editor).",
  },
];

/** Drops nodes matching a reviewed false positive; a rule with no nodes left is dropped. */
export function withoutReviewed(findings: AxeFinding[]): AxeFinding[] {
  return findings
    .map(f => ({ ...f, nodes: f.nodes.filter(n => !REVIEWED_FALSE_POSITIVES.some(r => r.rule === f.id && r.target.test(n.target))) }))
    .filter(f => f.nodes.length > 0);
}

export const isBlocking = (f: AxeFinding) => f.impact === "critical" || f.impact === "serious";

/** Human-readable summary: rule → WCAG → impact → elements. */
export function formatAxe(findings: AxeFinding[]): string {
  if (!findings.length) return "no axe violations";
  return findings.map(f => [
    `[${f.impact}] ${f.id}: ${f.help} (${f.wcag.join(", ") || "best practice"})`,
    `  ${f.helpUrl}`,
    ...f.nodes.slice(0, 6).map(n => `  - ${n.target}\n      ${n.html}\n      ${n.summary}`),
    ...(f.nodes.length > 6 ? [`  … ${f.nodes.length - 6} more`] : []),
  ].join("\n")).join("\n\n");
}
