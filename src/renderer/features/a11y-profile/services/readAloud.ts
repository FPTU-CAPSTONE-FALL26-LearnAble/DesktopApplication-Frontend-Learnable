import { a11ySettingsStore } from "../store/a11ySettings";

/**
 * Đọc to (TTS) cho SV nhìn kém không dùng screen reader. Không đụng announce()
 * (cây sync của web): chỉ nghe hai vùng aria-live mà nó ghi vào, và khi người
 * dùng bật "Read aloud" thì đọc lại đúng câu đó bằng speechSynthesis.
 */
export function startReadAloud(): () => void {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth) return () => {};

  const observer = new MutationObserver((records) => {
    if (!a11ySettingsStore.getState().readAloud) return;
    for (const record of records) {
      const region = (record.target instanceof Element
        ? record.target
        : record.target.parentElement
      )?.closest("[aria-live]");
      const text = region?.textContent?.trim();
      if (!region || !text) continue;
      // Câu khẩn (lỗi) cắt ngang câu đang đọc, như aria-live="assertive".
      if (region.getAttribute("aria-live") === "assertive") synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = document.documentElement.lang || "en";
      synth.speak(utterance);
    }
  });

  const watch = () =>
    document.querySelectorAll("[aria-live]").forEach((node) =>
      observer.observe(node, { childList: true, characterData: true, subtree: true }),
    );
  watch();

  const stopWhenOff = a11ySettingsStore.subscribe((s, prev) => {
    if (prev.readAloud && !s.readAloud) synth.cancel();
  });

  return () => {
    observer.disconnect();
    stopWhenOff();
    synth.cancel();
  };
}
