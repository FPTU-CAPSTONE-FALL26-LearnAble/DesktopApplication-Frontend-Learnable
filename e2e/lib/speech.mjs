// Speech and announcement capture helpers for LearnAble Desktop E2E tests.
// Layer 1 (always on): intercepts DOM live regions (aria-live / role=status|alert|log)
// and window.speechSynthesis.speak() calls inside Electron's renderer.
// Layer 2 (optional, --nvda on Windows): hooks into real NVDA via @guidepup/guidepup
// when available so we also get NVDA's actual spoken phrase log.

/**
 * Installs an init script on a Playwright Electron page that records every
 * announcement sent through ARIA live regions or the Web Speech API.
 */
export async function installSpeechSpy(page) {
  await page.addInitScript(() => {
    if (window.__learnableSpeechSpyInstalled) return;
    window.__learnableSpeechSpyInstalled = true;

    const events = [];
    const lastLiveText = new WeakMap();
    window.__learnableSpeechEvents = events;

    const push = (source, text, extra = {}) => {
      const cleaned = String(text ?? "").replace(/\s+/g, " ").trim();
      if (!cleaned) return;
      events.push({
        t: Date.now(),
        source,
        text: cleaned,
        ...extra,
      });
    };

    // 1. Capture Read aloud / Web Speech API calls
    const synth = window.speechSynthesis;
    if (synth && typeof synth.speak === "function") {
      const origSpeak = synth.speak.bind(synth);
      synth.speak = (utterance) => {
        push("tts", utterance?.text ?? "", {
          lang: utterance?.lang || undefined,
          rate: utterance?.rate || undefined,
        });
        return origSpeak(utterance);
      };
      const origCancel = synth.cancel?.bind(synth);
      if (origCancel) {
        synth.cancel = () => {
          events.push({ t: Date.now(), source: "tts-cancel", text: "" });
          return origCancel();
        };
      }
    }

    // 2. Capture ARIA live region updates
    const LIVE_SELECTOR = "[aria-live], [role='status'], [role='alert'], [role='log']";
    const inspectLive = (el) => {
      if (!(el instanceof Element)) return;
      const mode =
        el.getAttribute("aria-live") ||
        (el.getAttribute("role") === "alert" ? "assertive" : "polite");
      if (mode === "off") return;
      const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      const prev = lastLiveText.get(el) ?? "";
      if (text === prev) return;
      lastLiveText.set(el, text);
      if (text) {
        push("aria-live", text, {
          politeness: mode,
          role: el.getAttribute("role") || undefined,
          id: el.id || undefined,
        });
      }
    };

    const observer = new MutationObserver((mutations) => {
      const seen = new Set();
      for (const m of mutations) {
        const node = m.target instanceof Element ? m.target : m.target.parentElement;
        if (!node) continue;
        const live = node.closest(LIVE_SELECTOR);
        if (live && !seen.has(live)) {
          seen.add(live);
          inspectLive(live);
        }
        for (const added of m.addedNodes) {
          if (added instanceof Element) {
            if (added.matches(LIVE_SELECTOR) && !seen.has(added)) {
              seen.add(added);
              inspectLive(added);
            }
            added.querySelectorAll?.(LIVE_SELECTOR).forEach((child) => {
              if (!seen.has(child)) {
                seen.add(child);
                inspectLive(child);
              }
            });
          }
        }
      }
    });

    const startObserving = () => {
      if (!document.body) return;
      document.querySelectorAll(LIVE_SELECTOR).forEach(inspectLive);
      observer.observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["aria-live", "role"],
      });
    };

    if (document.body) startObserving();
    else document.addEventListener("DOMContentLoaded", startObserving, { once: true });
  });
}

export async function getSpeechEvents(page) {
  return page.evaluate(() => [...(window.__learnableSpeechEvents ?? [])]);
}

export async function clearSpeechEvents(page) {
  await page.evaluate(() => {
    if (Array.isArray(window.__learnableSpeechEvents)) {
      window.__learnableSpeechEvents.length = 0;
    }
  });
}

/** Finds repeated non-empty phrases within a single event list (potential double-speaking). */
export function findDuplicates(events) {
  const counts = new Map();
  for (const e of events) {
    if (!e.text) continue;
    const key = e.text.toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([text, count]) => ({ text, count }));
}

/** Summarizes the currently focused element the way an AT user encounters it. */
export async function describeFocus(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return { tag: "body", name: "" };
    const labelledBy = el.getAttribute("aria-labelledby");
    const labelText = labelledBy
      ? labelledBy
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
          .filter(Boolean)
          .join(" ")
      : "";
    const ariaLabel = el.getAttribute("aria-label") ?? "";
    const htmlLabel =
      el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent?.trim();
    const name = (ariaLabel || labelText || htmlLabel || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 140);
    return {
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute("role") || undefined,
      name,
      ariaChecked: el.getAttribute("aria-checked") || undefined,
      ariaPressed: el.getAttribute("aria-pressed") || undefined,
      ariaExpanded: el.getAttribute("aria-expanded") || undefined,
    };
  });
}
