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

const BLOCK_TAGS = new Set(["P", "DIV", "LI", "DT", "DD", "H1", "H2", "H3", "H4", "H5", "H6", "TD", "TH", "PRE"]);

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
  return joinSpoken(phrases.map((phrase) => phrase.replace(/\s+/g, " ")));
}

const referencedText = (element: Element, attribute: string): string =>
  (element.getAttribute(attribute) ?? "").split(/\s+/).filter(Boolean)
    .map((id) => {
      const ref = element.ownerDocument.getElementById(id);
      return ref ? blockText(ref) : "";
    }).filter(Boolean).join(". ");

const TEXT_INPUTS = new Set(["text", "email", "search", "tel", "url", "number"]);

/** What kind of element it is, in words, so a student knows what they can do there. Radios say "Selected" instead. */
function roleWord(target: HTMLElement): string {
  const role = target.getAttribute("role");
  if (role === "radio" || (target instanceof HTMLInputElement && target.type === "radio")) return "";
  if (role === "switch") return t.roles.switch;
  if (role === "slider" || (target instanceof HTMLInputElement && target.type === "range")) return t.roles.slider;
  if (role === "combobox") return t.roles.comboBox;
  if (role === "button" || (!role && target instanceof HTMLButtonElement)) return t.roles.button;
  if (role === "link" || (!role && target instanceof HTMLAnchorElement && target.hasAttribute("href"))) return t.roles.link;
  if (role === "tab") return t.roles.tab;
  if (role === "checkbox" || (target instanceof HTMLInputElement && target.type === "checkbox")) return t.roles.checkbox;
  if (target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && TEXT_INPUTS.has(target.type))) return t.roles.editText;
  if (target instanceof HTMLInputElement && target.type === "password") return t.roles.password;
  if (target instanceof HTMLSelectElement) return t.roles.comboBox;
  const heading = /^H([1-6])$/.exec(target.tagName);
  return heading ? t.heading(heading[1]) : "";
}

const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** Longer than this, a text box says how many words it holds instead of reading them all. */
const LONG_TEXT = 120;

/**
 * What a control holds, as a screen reader says it on focus: a field's text ("Blank" when empty; a password only its
 * length), a long text box its word count, a slider's value, a list box's chosen entry. Empty for anything else.
 */
export function valueText(target: HTMLElement): string {
  const role = target.getAttribute("role");
  if (role === "slider" || (target instanceof HTMLInputElement && target.type === "range")) {
    return target.getAttribute("aria-valuetext") || target.getAttribute("aria-valuenow") ||
      (target instanceof HTMLInputElement ? target.value : "");
  }
  if (target instanceof HTMLInputElement && target.type === "password") {
    return target.value ? t.characters(target.value.length) : t.blank;
  }
  if (target instanceof HTMLInputElement && TEXT_INPUTS.has(target.type)) return target.value || t.blank;
  if (target instanceof HTMLTextAreaElement) {
    const text = target.value.trim();
    if (!text) return t.blank;
    return text.length > LONG_TEXT ? t.words(wordCount(text)) : text;
  }
  if (target instanceof HTMLSelectElement) return target.selectedOptions[0]?.text.trim() ?? "";
  return "";
}

/** A choice's state: radios and options say selected, checkboxes checked, switches on or off. */
function choiceState(target: HTMLElement): string {
  const role = target.getAttribute("role");
  const native = target instanceof HTMLInputElement ? target.type : "";
  const ariaChecked = target.getAttribute("aria-checked");
  if (role === "switch") return ariaChecked === "true" ? t.on : t.off;
  if (role === "checkbox" || role === "menuitemcheckbox" || (!role && native === "checkbox")) {
    const checked = ariaChecked ?? String((target as HTMLInputElement).checked);
    if (checked === "mixed") return t.partlyChecked;
    return checked === "true" ? t.checked : t.notChecked;
  }
  if (role === "radio" || role === "menuitemradio" || (!role && native === "radio")) {
    const checked = ariaChecked ?? String((target as HTMLInputElement).checked);
    return checked === "true" ? t.selected : t.notSelected;
  }
  if (ariaChecked !== null) return ariaChecked === "true" ? t.selected : t.notSelected;
  // Tabs and list entries say only when they are the selected one, as screen readers do.
  return target.getAttribute("aria-selected") === "true" ? t.selected : "";
}

/** States a screen reader would also say: pressed, expanded, required, invalid, unavailable, and a keyboard shortcut. */
function stateWords(target: HTMLElement): string[] {
  const pressed = target.getAttribute("aria-pressed");
  const expanded = target.getAttribute("aria-expanded");
  const required = target.getAttribute("aria-required") === "true" || ("required" in target && target.required === true);
  const disabled = target.getAttribute("aria-disabled") === "true" || ("disabled" in target && target.disabled === true);
  const shortcut = target.getAttribute("aria-keyshortcuts");
  return [
    pressed === "true" ? t.pressed : pressed === "false" ? t.notPressed : "",
    expanded === "true" ? t.expanded : expanded === "false" ? t.collapsed : "",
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
const FOCUSABLE = 'a[href], button, input, select, textarea, [contenteditable="true"], [tabindex]:not([tabindex="-1"])';
const CONTROL_ROLES = new Set(["button", "link", "checkbox", "radio", "switch", "slider", "tab", "option", "combobox",
  "textbox", "menuitem", "menuitemcheckbox", "menuitemradio", "spinbutton", "searchbox", "treeitem", "gridcell"]);

/**
 * A panel that takes focus only so it can be scrolled, such as a coding problem statement: focusable, not a control,
 * with nothing focusable inside. Its text is read after its name, since there is no other way to reach it.
 */
function isReadablePanel(target: HTMLElement): boolean {
  if (target.tabIndex < 0 || target.matches("a[href], button, input, select, textarea, summary, [contenteditable]")) return false;
  const role = target.getAttribute("role");
  if (role && CONTROL_ROLES.has(role)) return false;
  return target.querySelector(FOCUSABLE) === null;
}

/**
 * Joins spoken parts with a full stop, but not after a part that already ends a sentence: "Ready? Start", not
 * "Ready?. Start".
 */
export function joinSpoken(parts: string[]): string {
  return parts.map((part) => part.trim()).filter(Boolean).reduce((spoken, part) => {
    if (!spoken) return part;
    return /[.?!:…]$/.test(spoken) ? `${spoken} ${part}` : `${spoken}. ${part}`;
  }, "");
}

/**
 * What an element says when it is read: its name (aria-labelledby, aria-label, its labels or its own text), what
 * kind of element it is, what it holds, its states, its description (aria-describedby) and, for a choice, whether it
 * is selected, checked or on. A panel that takes focus only to scroll also reads its text. Empty when there is
 * nothing to say.
 */
export function describeElement(target: HTMLElement): string {
  // Never dump the entire document if focus falls back to <body> or <html> (e.g. a submit button becomes disabled).
  if (target === target.ownerDocument.body || target === target.ownerDocument.documentElement) return "";
  const readingStop = target.hasAttribute("data-readable");
  const panel = !readingStop && isReadablePanel(target);
  const labelText = [...target.ownerDocument.querySelectorAll("label")]
    .filter((label) => label.control === target)
    .map((label) => accessibleText(label)).filter(Boolean).join(". ");
  const control = target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement;
  const named = referencedText(target, "aria-labelledby") || target.getAttribute("aria-label") || labelText;
  const name = named ||
    (readingStop || panel ? blockText(target) : control ? accessibleText(target) : target.textContent?.trim());
  const content = panel && named ? blockText(target) : "";
  const description = referencedText(target, "aria-describedby");
  const state = choiceState(target);
  const current = target.getAttribute("aria-current") === "step" ? t.currentStep : "";
  if (!name && !description && !state) return "";
  return joinSpoken([name ?? "", roleWord(target), valueText(target), ...stateWords(target), description, state, current,
    content]);
}

/** How much text is read after a screen's main heading, in characters; the block that crosses it is still read. */
const READ_ON_LIMIT = 1200;
const READ_ON_BLOCKS = "p, li, dt, dd, h2, h3, h4, h5, h6, td, th, caption, figcaption, blockquote, pre, [data-readable]";

/** A block for reading on: a text element, or any element with text of its own and no control inside. */
const isReadOnBlock = (element: Element) => element.matches(READ_ON_BLOCKS) ||
  ([...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) &&
    element.querySelector(FOCUSABLE) === null);

/**
 * The text that introduces a screen, for a main heading that has no description of its own: the text blocks after
 * it, up to the first thing that takes focus or the next main heading (h1). Read aloud says it after the heading, so a
 * student hears what the screen is for. Screen readers are not given it: their users read on themselves.
 */
export function readOn(heading: HTMLElement): string {
  const root = heading.closest("main") ?? heading.ownerDocument.body;
  const parts: string[] = [];
  const taken: Element[] = [];
  let length = 0;
  for (const element of root.querySelectorAll("*")) {
    if (length >= READ_ON_LIMIT) break;
    if (!(heading.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
    if (heading.contains(element)) continue;
    // Hidden text is skipped, and so is a live message: it was already said when it appeared.
    if (element.closest('[hidden], [aria-hidden="true"], [inert], [aria-live], [role="status"], [role="alert"]')) continue;
    if (element.matches(FOCUSABLE) || element.tagName === "H1") break;
    if (taken.some((block) => block.contains(element)) || !isReadOnBlock(element)) continue;
    const text = blockText(element);
    if (text) parts.push(text);
    length += text.length;
    taken.push(element);
  }
  return joinSpoken(parts);
}
