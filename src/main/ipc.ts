import { BrowserWindow, ipcMain } from "electron";

/**
 * Kênh IPC có kiểu — vòng đời bài thi + trạng thái camera (§4).
 * Renderer chỉ thấy bề mặt preload; không bao giờ thấy ipcRenderer trực tiếp.
 */

export const IPC = {
  examStarted: "exam:started",
  examSubmitted: "exam:submitted",
  cameraState: "camera:state",
} as const;

let examInProgress = false;

export function registerIpcHandlers(): void {
  // Đang thi: chặn đóng cửa sổ "vô tình" (Alt+F4) — nộp bài xong mới thả.
  ipcMain.on(IPC.examStarted, (event) => {
    examInProgress = true;
    const win = BrowserWindow.fromWebContents(event.sender);
    win?.on("close", blockCloseWhileExam);
  });

  ipcMain.on(IPC.examSubmitted, (event) => {
    examInProgress = false;
    const win = BrowserWindow.fromWebContents(event.sender);
    win?.removeListener("close", blockCloseWhileExam);
  });

  // Trạng thái camera cho UI (RULE-08 — sinh viên luôn biết camera bật/tắt)
  ipcMain.on(IPC.cameraState, (_event, _state: "on" | "off") => {
    // Điểm nối tương lai: ghi log giám sát, hiển thị indicator ở taskbar…
  });
}

function blockCloseWhileExam(e: Electron.Event): void {
  if (examInProgress) e.preventDefault();
}
