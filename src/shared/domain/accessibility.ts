export const TEXT_SCALES = [100, 125, 150, 200] as const;
export type TextScale = (typeof TEXT_SCALES)[number];

/** Page zoom steps, in percent of the standard layout. */
export const ZOOM_LEVELS = [100, 125, 150, 175, 200] as const;
export type ZoomLevel = (typeof ZOOM_LEVELS)[number];

/** Reading speeds Read aloud supports, as multiples of the voice's normal speed. */
export const SPEECH_RATE = { min: 0.5, max: 2 } as const;

/**
 * The colour themes, one per value of the Backend's `ContrastTheme`. Mirrors `CONTRAST_THEMES` in the synced
 * `renderer/shared/a11y/contrastTheme.ts` (the domain may not import the renderer); the store applies a theme through
 * that helper, so the typecheck fails if the two lists drift apart.
 */
export type ContrastTheme = "default" | "dark" | "yellow" | "white";

export interface A11ySettings {
  textScale: TextScale;
  /**
   * Đọc to các thông báo bằng giọng máy (Web Speech). Mặc định TẮT: người dùng
   * NVDA/Narrator đã nghe qua aria-live, bật thêm sẽ nghe mỗi câu hai lần.
   */
  readAloud: boolean;
  theme: ContrastTheme;
  /** Read aloud speed, between `SPEECH_RATE.min` and `SPEECH_RATE.max`. */
  speechRate: number;
  zoom: ZoomLevel;
}

/** The player's built-in settings, used when a student's preferences are unavailable. */
export const DEFAULT_A11Y_SETTINGS: A11ySettings = { textScale: 100, readAloud: false, theme: "default", speechRate: 1, zoom: 100 };
