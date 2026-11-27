/**
 * The window frame (margin, title strip, window controls, page edge) follows the machine's
 * Windows theme, not the app's: Mica where Windows supports it, Windows' own solid frame
 * colours elsewhere, and the system colours under Windows High Contrast.
 */

/** Mica needs Windows 11 22H2 (build 22621) or later. */
const MICA_MIN_BUILD = 22621;

export function supportsMica(platform: NodeJS.Platform, systemVersion: string): boolean {
  if (platform !== "win32") return false;
  const build = Number(systemVersion.split(".")[2]);
  return Number.isInteger(build) && build >= MICA_MIN_BUILD;
}

export interface FrameTheme {
  material: "mica" | "none";
  /** Window background (#AARRGGBB): transparent over Mica so the material shows. */
  background: string;
  /** The 1 px ring around the page (#AARRGGBB). */
  edge: string;
  /** Title text and window control symbols (#RRGGBB). */
  text: string;
  /** Window controls background (CSS colour): transparent over Mica. */
  controls: string;
}

export interface SystemTheme {
  dark: boolean;
  highContrast: boolean;
  mica: boolean;
  /** Windows system colours, read only under High Contrast. */
  systemColors?: { window: string; windowText: string };
}

const TRANSPARENT = "#00000000";

export function frameTheme(system: SystemTheme): FrameTheme {
  if (system.highContrast) {
    // High Contrast: no material; the user's chosen window and text colours, edge in the text colour.
    const window = system.systemColors?.window ?? (system.dark ? "#000000" : "#ffffff");
    const text = system.systemColors?.windowText ?? (system.dark ? "#ffffff" : "#000000");
    return { material: "none", background: window, edge: text, text, controls: window };
  }
  if (system.mica) {
    return system.dark
      ? { material: "mica", background: TRANSPARENT, edge: "#1fffffff", text: "#ffffff", controls: TRANSPARENT }
      : { material: "mica", background: TRANSPARENT, edge: "#14000000", text: "#1b1b1b", controls: TRANSPARENT };
  }
  // Older Windows: Windows 11's solid title bar colours.
  return system.dark
    ? { material: "none", background: "#202020", edge: "#3a3a3a", text: "#ffffff", controls: "#202020" }
    : { material: "none", background: "#f3f3f3", edge: "#e0e0e0", text: "#1b1b1b", controls: "#f3f3f3" };
}
