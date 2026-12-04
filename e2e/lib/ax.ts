import type { Page } from "@playwright/test";

/** One node of Chromium's computed accessibility tree (CDP Accessibility.getFullAXTree). */
export interface AXNode {
  nodeId: string;
  ignored: boolean;
  role?: { value: string };
  name?: { value: string };
  properties?: { name: string; value: { value: unknown } }[];
  childIds?: string[];
  parentId?: string;
  backendDOMNodeId?: number;
}

export interface AXTree { nodes: AXNode[]; byId: Map<string, AXNode>; root: AXNode | undefined }

export const LANDMARK_ROLES = new Set(["banner", "main", "navigation", "contentinfo", "complementary", "region", "form", "search"]);
const QUIET_ROLES = new Set(["none", "generic", "InlineTextBox", "LineBreak"]);

/** Reads the same tree NVDA gets through IA2/UIA. */
export async function axTree(page: Page): Promise<AXTree> {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Accessibility.enable");
    const { nodes } = (await cdp.send("Accessibility.getFullAXTree")) as { nodes: AXNode[] };
    const byId = new Map(nodes.map(n => [n.nodeId, n]));
    return { nodes, byId, root: nodes.find(n => !n.parentId) };
  } finally {
    await cdp.detach().catch(() => undefined);
  }
}

export const role = (n: AXNode) => n.role?.value ?? "";
export const name = (n: AXNode) => (n.name?.value ?? "").trim();
export const prop = (n: AXNode, key: string) => n.properties?.find(p => p.name === key)?.value.value;

/** Nodes in document (reading) order, skipping ignored ones but keeping their exposed descendants. */
export function walk(tree: AXTree, visit: (n: AXNode, depth: number) => void): void {
  const go = (n: AXNode | undefined, depth: number) => {
    if (!n) return;
    const shown = !n.ignored;
    if (shown) visit(n, depth);
    for (const id of n.childIds ?? []) go(tree.byId.get(id), shown ? depth + 1 : depth);
  };
  go(tree.root, 0);
}

export function exposed(tree: AXTree): AXNode[] {
  const out: AXNode[] = [];
  walk(tree, n => out.push(n));
  return out;
}

export interface Heading { level: number; name: string }
export function headings(tree: AXTree): Heading[] {
  return exposed(tree).filter(n => role(n) === "heading").map(n => ({ level: Number(prop(n, "level") ?? 0), name: name(n) }));
}

/** Problems in the heading outline: no h1, more than one h1, or a skipped level. */
export function headingProblems(list: Heading[]): string[] {
  const problems: string[] = [];
  const h1 = list.filter(h => h.level === 1);
  if (h1.length === 0) problems.push("no h1");
  if (h1.length > 1) problems.push(`${h1.length} h1s: ${h1.map(h => JSON.stringify(h.name)).join(", ")}`);
  let previous = 0;
  for (const h of list) {
    if (previous && h.level > previous + 1) problems.push(`h${previous} → h${h.level} skips a level at ${JSON.stringify(h.name)}`);
    previous = h.level;
  }
  for (const h of list) if (!h.name) problems.push(`empty h${h.level}`);
  return problems;
}

export interface Landmark { role: string; name: string }
export function landmarks(tree: AXTree): Landmark[] {
  return exposed(tree).filter(n => LANDMARK_ROLES.has(role(n))).map(n => ({ role: role(n), name: name(n) }));
}

/** Missing main, or two landmarks of the same role that a screen reader cannot tell apart. */
export function landmarkProblems(list: Landmark[]): string[] {
  const problems: string[] = [];
  const mains = list.filter(l => l.role === "main");
  if (mains.length !== 1) problems.push(`${mains.length} main landmarks`);
  const byRole = new Map<string, Landmark[]>();
  for (const l of list) byRole.set(l.role, [...(byRole.get(l.role) ?? []), l]);
  for (const [r, same] of byRole) {
    if (r === "region" || same.length < 2) continue;
    const names = same.map(l => l.name);
    if (new Set(names).size !== names.length) problems.push(`${same.length} ${r} landmarks without unique names: ${names.map(n => JSON.stringify(n)).join(", ")}`);
  }
  return problems;
}

/**
 * Tab stops with no name, or exposed only as a generic container. Nodes focusable only by script
 * (tabindex="-1", e.g. CodeMirror's scroller) are not Tab stops and are skipped.
 */
export async function nameRoleProblems(page: Page, tree: AXTree): Promise<string[]> {
  const cdp = await page.context().newCDPSession(page);
  const scriptOnly = async (n: AXNode) => {
    if (!n.backendDOMNodeId) return false;
    const { node } = (await cdp.send("DOM.describeNode", { backendNodeId: n.backendDOMNodeId })) as { node: { attributes?: string[] } };
    const attrs = node.attributes ?? [];
    const i = attrs.indexOf("tabindex");
    return i >= 0 && Number(attrs[i + 1]) < 0;
  };
  const problems: string[] = [];
  try {
    for (const n of exposed(tree)) {
      if (prop(n, "focusable") !== true) continue;
      if (await scriptOnly(n)) continue;
    const r = role(n);
    if (r === "RootWebArea" || r === "textbox" && prop(n, "editable") === "richtext" && name(n)) continue;
    if (r === "generic" || r === "none") problems.push(`focusable ${r} with no role (name ${JSON.stringify(name(n))})`);
    else if (!name(n) && !["RootWebArea", "scrollbar", "listbox", "tabpanel", "dialog", "alertdialog"].includes(r)) problems.push(`${r} with no accessible name`);
    }
  } finally {
    await cdp.detach().catch(() => undefined);
  }
  return problems;
}

/** Indented outline of the exposed tree, for failure attachments and audit evidence. */
export async function axSnapshotText(page: Page): Promise<string> {
  const tree = await axTree(page);
  const lines: string[] = [];
  walk(tree, (n, depth) => {
    const r = role(n);
    if (QUIET_ROLES.has(r) && !name(n)) return;
    if (r === "StaticText") return;
    const states = (n.properties ?? [])
      .filter(p => ["checked", "selected", "expanded", "disabled", "invalid", "required", "pressed", "modal", "level", "focused"].includes(p.name))
      .filter(p => p.value.value !== false && p.value.value !== "false")
      .map(p => (p.value.value === true ? p.name : `${p.name}=${String(p.value.value)}`));
    lines.push(`${"  ".repeat(depth)}${r} ${JSON.stringify(name(n))}${states.length ? ` [${states.join(", ")}]` : ""}`);
  });
  return lines.join("\n");
}
