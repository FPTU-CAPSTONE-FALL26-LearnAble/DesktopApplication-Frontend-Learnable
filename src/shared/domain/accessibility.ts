export const TEXT_SCALES = [100, 125, 150, 200] as const;
export type TextScale = (typeof TEXT_SCALES)[number];

export interface A11ySettings {
  textScale: TextScale;
  /**
   * Đọc to các thông báo bằng giọng máy (Web Speech). Mặc định TẮT: người dùng
   * NVDA/Narrator đã nghe qua aria-live, bật thêm sẽ nghe mỗi câu hai lần.
   */
  readAloud: boolean;
  dark: boolean;
}
