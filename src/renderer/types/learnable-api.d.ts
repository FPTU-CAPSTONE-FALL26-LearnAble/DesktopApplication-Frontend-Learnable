/** Kiểu của bề mặt preload — renderer dùng window.learnable, không import gì từ Electron. */
interface LearnableApi {
  examStarted(): void;
  examSubmitted(): void;
  reportCameraState(state: "on" | "off"): void;
}

interface Window {
  /** undefined khi chạy test jsdom / storybook — luôn dùng optional chaining */
  learnable?: LearnableApi;
}
