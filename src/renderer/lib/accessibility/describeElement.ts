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

const referencedText = (element: Element, attribute: string): string =>
  (element.getAttribute(attribute) ?? "").split(/\s+/).filter(Boolean)
    .map((id) => {
      const ref = element.ownerDocument.getElementById(id);
      return ref ? accessibleText(ref) : "";
    }).filter(Boolean).join(". ");

/**
 * What an element says when it is read: its name (aria-labelledby, aria-label, its labels or its own text), its
 * description (aria-describedby) and, for a choice, whether it is selected. Empty when there is nothing to say.
 */
export function describeElement(target: HTMLElement): string {
  const labelText = [...target.ownerDocument.querySelectorAll("label")]
    .filter((label) => label.control === target)
    .map((label) => accessibleText(label)).filter(Boolean).join(". ");
  const name = referencedText(target, "aria-labelledby") || target.getAttribute("aria-label") ||
    labelText || target.textContent?.trim();
  const description = referencedText(target, "aria-describedby");
  const role = target.getAttribute("role");
  const checked = target.getAttribute("aria-checked") ?? (target instanceof HTMLInputElement && target.type === "radio" ? String(target.checked) : null);
  const state = role === "radio" || checked !== null ? (checked === "true" ? "Selected" : "Not selected") : "";
  return [name, description, state].filter(Boolean).join(". ");
}
