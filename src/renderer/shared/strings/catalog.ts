/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
/**
 * The interface language, and copy that follows it.
 *
 * Copy is read the way it always has been — `const t = vi.home` at the top of a
 * module — so a catalog made with `localized()` is one object for the life of
 * the app, and switching language rewrites its contents in place. Nested
 * objects keep their identity, so `t` above stays current. The host re-renders
 * its tree after `setLocale()` so the new words reach the screen.
 *
 * English is the default; Vietnamese only appears once the student chooses it.
 * A host that never calls `setLocale()` (the desktop app, for now) stays in
 * English, as before.
 */

export type Locale = "en" | "vi";

/** The same shape as an English catalog, with any wording allowed in each slot. */
export type Catalog<T> = T extends string
  ? string
  : T extends (...args: infer A) => infer R
    ? (...args: A) => Catalog<R>
    : T extends object
      ? { readonly [K in keyof T]: Catalog<T[K]> }
      : T;

type Entry = { live: object; byLocale: Record<Locale, object> };

const entries: Entry[] = [];
let current: Locale = "en";

const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function copy<T>(value: T): T {
  if (Array.isArray(value)) return value.map(copy) as T;
  if (isPlain(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, copy(v)])) as T;
  return value;
}

/** Writes `source` into `target` without replacing any nested object or array. */
function fill(target: Record<string, unknown> | unknown[], source: Record<string, unknown> | unknown[]): void {
  if (Array.isArray(target) && Array.isArray(source)) {
    target.length = source.length;
    source.forEach((value, index) => {
      const existing = target[index];
      if ((isPlain(existing) && isPlain(value)) || (Array.isArray(existing) && Array.isArray(value))) fill(existing, value);
      else target[index] = copy(value);
    });
    return;
  }
  const into = target as Record<string, unknown>;
  for (const [key, value] of Object.entries(source)) {
    const existing = into[key];
    if ((isPlain(existing) && isPlain(value)) || (Array.isArray(existing) && Array.isArray(value))) fill(existing, value);
    else into[key] = copy(value);
  }
}

/**
 * A catalog that follows the interface language. Pass the English copy and its
 * Vietnamese translation; read the result exactly like the English object.
 */
export function localized<T extends object>(english: T, vietnamese: Catalog<T>): T {
  const live = copy(english);
  const entry: Entry = { live, byLocale: { en: english, vi: vietnamese as object } };
  entries.push(entry);
  if (current !== "en") fill(live as Record<string, unknown>, entry.byLocale[current] as Record<string, unknown>);
  return live;
}

/** Switches every localized catalog, and the page's `lang`, to `locale`. */
export function setLocale(locale: Locale): void {
  if (locale === current) return;
  current = locale;
  for (const entry of entries) fill(entry.live as Record<string, unknown>, entry.byLocale[locale] as Record<string, unknown>);
  if (typeof document !== "undefined") document.documentElement.lang = locale;
}

export const getLocale = (): Locale => current;

/** The locale to format dates and numbers in. */
export const dateLocale = (): string => (current === "vi" ? "vi-VN" : "en-GB");

/** A date formatter that follows the interface language; use it where `new Intl.DateTimeFormat("en-GB", …)` was. */
export function localDateFormat(options: Intl.DateTimeFormatOptions): { format: (date: Date | number) => string } {
  const byLocale = new Map<string, Intl.DateTimeFormat>();
  return {
    format: (date) => {
      const locale = dateLocale();
      let format = byLocale.get(locale);
      if (!format) {
        format = new Intl.DateTimeFormat(locale, options);
        byLocale.set(locale, format);
      }
      return format.format(date);
    },
  };
}
