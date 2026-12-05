/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
/**
 * The colour themes a student can read in, one per value of the Backend's
 * `ContrastTheme` enum (Default, Dark, HighContrast, Light). Web and desktop
 * share this list, so a theme saved on one shows the same on the other.
 *
 * A theme is applied to an element (usually `<html>`) as `data-contrast` plus
 * the `dark` class for the dark ones; `shared/tokens/tokens.css` does the rest.
 * Every theme except the default sets `data-contrast`, which also switches the
 * code editor to its single-colour palette.
 */
export const CONTRAST_THEMES = ["default", "dark", "yellow", "white"] as const;
export type ContrastTheme = (typeof CONTRAST_THEMES)[number];

const DARK_THEMES: ReadonlySet<ContrastTheme> = new Set(["dark", "yellow"]);

/**
 * Themes that were folded into the closest remaining one: "white on black"
 * (`black`) and the exam player's own `inverted` and `yellowOnBlack`.
 */
const RETIRED: Readonly<Record<string, ContrastTheme>> = {
  black: "yellow",
  yellowOnBlack: "yellow",
  inverted: "dark",
};

export const isContrastTheme = (value: unknown): value is ContrastTheme =>
  CONTRAST_THEMES.includes(value as ContrastTheme);

export const isDarkTheme = (theme: ContrastTheme) => DARK_THEMES.has(theme);

/** A stored value as a current theme: retired names move on, unknown ones fall back. */
export function toContrastTheme(value: unknown, fallback: ContrastTheme = "default"): ContrastTheme {
  if (isContrastTheme(value)) return value;
  return (typeof value === "string" && RETIRED[value]) || fallback;
}

/** Shows a theme on an element, `<html>` unless another is given. */
export function applyContrastTheme(
  theme: ContrastTheme,
  root: HTMLElement = document.documentElement,
) {
  root.classList.toggle("dark", isDarkTheme(theme));
  if (theme === "default") delete root.dataset.contrast;
  else root.dataset.contrast = theme;
  // Native controls (scrollbars, selects) follow the theme too.
  if (theme === "default") root.style.removeProperty("color-scheme");
  else root.style.colorScheme = isDarkTheme(theme) ? "dark" : "light";
}
