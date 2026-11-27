import { readAloud as t } from "@/strings";

/** The text a screen reader would hear inside `root`, skipping anything hidden with aria-hidden. */
export function accessibleText(root: Element): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      if (node.textContent) parts.push(node.textContent);
      return;
    }
    if (node instanceof Element) {
      if (node.getAttribute("aria-hidden") === "true") return;
      node.childNodes.forEach(walk);
    }
  };
  walk(root);
  return parts.join("").trim();
}

const BLOCK_TAGS = new Set(["P", "DIV", "LI", "DT", "DD", "H1", "H2", "H3", "H4", "H5", "H6", "TD", "TH"]);

/**
 * Text of a grouped block (`data-readable`), with its inner blocks read as separate phrases: a label/value tile reads
 * "Room. BE-301", not "RoomBE-301". Skips aria-hidden content.
 */
export function blockText(root: Element): string {
  const phrases: string[] = [];
  let current = "";
  const flush = () => { if (current.trim()) phrases.push(current.trim()); current = ""; };
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) { current += node.textContent ?? ""; return; }
    if (!(node instanceof Element) || node.getAttribute("aria-hidden") === "true") return;
    const block = BLOCK_TAGS.has(node.tagName);
    if (block) flush();
    node.childNodes.forEach(walk);
    if (block) flush();
  };
  walk(root);
  flush();
  return phrases.map((phrase) => phrase.replace(/\s+/g, " ")).join(". ");
}

const referencedText = (element: Element, attribute: string): string =>
  (element.getAttribute(attribute) ?? "").split(/\s+/).filter(Boolean)
    .map((id) => {
      const ref = element.ownerDocument.getElementById(id);
      return ref ? accessibleText(ref) : "";
    }).filter(Boolean).join(". ");

const TEXT_INPUTS = new Set(["text", "email", "search", "tel", "url", "number"]);

/** What kind of element it is, in words, so a student knows what they can do there. Radios say "Selected" instead. */
function roleWord(target: HTMLElement): string {
  const role = target.getAttribute("role");
  if (role === "radio" || (target instanceof HTMLInputElement && target.type === "radio")) return "";
  if (role === "button" || (!role && target instanceof HTMLButtonElement)) return t.roles.button;
  if (role === "link" || (!role && target instanceof HTMLAnchorElement && target.hasAttribute("href"))) return t.roles.link;
  if (role === "tab") return t.roles.tab;
  if (role === "switch") return t.roles.switch;
  if (role === "checkbox" || (target instanceof HTMLInputElement && target.type === "checkbox")) return t.roles.checkbox;
  if (target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && TEXT_INPUTS.has(target.type))) return t.roles.editText;
  if (target instanceof HTMLInputElement && target.type === "password") return t.roles.password;
  if (target instanceof HTMLSelectElement) return t.roles.comboBox;
  const heading = /^H([1-6])$/.exec(target.tagName);
  return heading ? t.heading(heading[1]) : "";
}

/** States a screen reader would also say: pressed, required, invalid, unavailable, and a keyboard shortcut. */
function stateWords(target: HTMLElement): string[] {
  const pressed = target.getAttribute("aria-pressed");
  const required = target.getAttribute("aria-required") === "true" || ("required" in target && target.required === true);
  const disabled = target.getAttribute("aria-disabled") === "true" || ("disabled" in target && target.disabled === true);
  const shortcut = target.getAttribute("aria-keyshortcuts");
  return [
    pressed === "true" ? t.pressed : pressed === "false" ? t.notPressed : "",
    required ? t.required : "",
    target.getAttribute("aria-invalid") === "true" ? t.invalid : "",
    disabled ? t.unavailable : "",
    shortcut ? t.shortcut(shortcut.split(" ")[0].replaceAll("+", " + ")) : "",
  ].filter(Boolean);
}

const AREA_TAGS = new Set(["FORM", "NAV", "SECTION", "FIELDSET", "HEADER", "FOOTER", "ASIDE", "OL", "UL", "DL"]);
const AREA_ROLES = new Set(["group", "region", "dialog", "alertdialog", "radiogroup", "navigation", "form"]);

/** A fieldset's visible or visually hidden legend names it. */
const legendOf = (area: Element) =>
  area.tagName === "FIELDSET" ? [...area.children].find((child) => child.tagName === "LEGEND") ?? null : null;

/**
 * Named areas (a labelled form, region, section, list, header, footer, group or dialog, or a fieldset with a
 * legend) that hold `element`, outermost first.
 */
function namedAreas(element: Element): Element[] {
  const areas: Element[] = [];
  for (let node = element.parentElement; node && node !== node.ownerDocument.body; node = node.parentElement) {
    const named = node.hasAttribute("aria-label") || node.hasAttribute("aria-labelledby") || legendOf(node) !== null;
    if (named && (AREA_TAGS.has(node.tagName) || AREA_ROLES.has(node.getAttribute("role") ?? ""))) areas.unshift(node);
  }
  return areas;
}

const areaName = (area: Element) => {
  const legend = legendOf(area);
  return referencedText(area, "aria-labelledby") || area.getAttribute("aria-label") || (legend ? accessibleText(legend) : "");
};

/** True when the area is named by its own heading and that heading is what is being read: say it once. */
function namedBy(area: Element, target: Element): boolean {
  const ids = (area.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean);
  return ids.some((id) => {
    const label = area.ownerDocument.getElementById(id);
    return Boolean(label && (label.contains(target) || target.contains(label)));
  });
}

/**
 * The names of the areas focus has just moved into, as a screen reader says "Sign-in form" on entering it. Areas the
 * previous element was already inside are not repeated.
 */
export function enteredAreas(previous: Element | null, next: Element): string[] {
  const before = new Set(previous ? namedAreas(previous) : []);
  const names = namedAreas(next).filter((area) => !before.has(area) && !namedBy(area, next)).map(areaName).filter(Boolean);
  // A group inside a fieldset often shares its name; say it once.
  return names.filter((name, index) => name !== names[index - 1]);
}

/**
 * What an element says when it is read: its name (aria-labelledby, aria-label, its labels or its own text), what
 * kind of element it is, its states, its description (aria-describedby) and, for a choice, whether it is selected.
 * Empty when there is nothing to say.
 */
export function describeElement(target: HTMLElement): string {
  // Text reached only for Read aloud (useReadableText) is read like a screen reader would: no hidden decoration.
  const readingStop = target.hasAttribute("data-readable") || target.hasAttribute("data-read-aloud-stop");
  const labelText = [...target.ownerDocument.querySelectorAll("label")]
    .filter((label) => label.control === target)
    .map((label) => accessibleText(label)).filter(Boolean).join(". ");
  const control = target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement;
  const name = referencedText(target, "aria-labelledby") || target.getAttribute("aria-label") ||
    labelText || (readingStop ? blockText(target) : control ? accessibleText(target) : target.textContent?.trim());
  const description = referencedText(target, "aria-describedby");
  const role = target.getAttribute("role");
  const checked = target.getAttribute("aria-checked") ?? (target instanceof HTMLInputElement && target.type === "radio" ? String(target.checked) : null);
  const state = role === "switch"
    ? (checked === "true" ? t.on : t.off)
    : role === "radio" || checked !== null ? (checked === "true" ? t.selected : t.notSelected) : "";
  const current = target.getAttribute("aria-current") === "step" ? t.currentStep : "";
  if (!name && !description && !state) return "";
  return [name, roleWord(target), ...stateWords(target), description, state, current].filter(Boolean).join(". ");
}
