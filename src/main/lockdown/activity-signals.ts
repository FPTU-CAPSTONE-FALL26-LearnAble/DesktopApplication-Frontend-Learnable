import type { ActivityPlatform, ActivityShortcut, ActivitySignal } from "@shared/domain/activity";

/** What the exam service accepts as a process name (backend `ExamActivityMetadata`). */
const PROCESS_NAME = /^[\p{L}\p{N} ._-]{1,128}$/u;
const shortcuts: Record<string, ActivityShortcut> = { "alt-tab": "ALT_TAB", "windows-key": "WIN_KEY", "windows-tab": "WIN_KEY", "alt-f4": "ALT_F4" };
const clipboard = { "clipboard-copy": "COPY_ATTEMPTED", "clipboard-cut": "CUT_ATTEMPTED", "clipboard-paste": "PASTE_ATTEMPTED" } as const;

export function activityPlatform(platform: string = process.platform): ActivityPlatform | undefined {
  return platform === "win32" ? "Windows" : platform === "darwin" ? "macOS" : platform === "linux" ? "Linux" : undefined;
}

/**
 * Turns main's own observations (the coordinator's `record`) into activity-logging events. Only allow-listed facts leave
 * main: never window titles, URLs, paths or applications outside the policy's list. Stateful per subscriber, so that
 * policy-listed applications are reported when they appear and when they go.
 */
export function createActivitySignalMapper(platform = activityPlatform()) {
  let running = new Set<string>();
  /** One disconnect per outage: the first failed read, or the reconnection window running out with none before it. */
  let offline = false;
  const app = (processName: string) => ({ processName, ...(platform && { platform }) });
  return (observation: { type: string; metadata?: Record<string, string> }): ActivitySignal[] => {
    const { type, metadata = {} } = observation;
    switch (type) {
      case "focus-lost-observation": return [{ type: "EXAM_WINDOW_FOCUS_LOST", metadata: {} }];
      case "focus-restored": return [{ type: "EXAM_WINDOW_FOCUS_GAINED", metadata: {} }];
      // Main brings the window straight back, so the minimize is over as soon as it is seen.
      case "window.minimize":
      case "window.hide": return [{ type: "EXAM_WINDOW_MINIMIZED", metadata: {} }, { type: "EXAM_WINDOW_RESTORED", metadata: {} }];
      case "window.leave-full-screen": return [{ type: "FULLSCREEN_EXITED", metadata: {} }];
      // Main's own reads of the exam service: a failed read, then the 30-second window running out, then contact again.
      case "connectivity.interrupted":
      case "connectivity.lost": {
        if (offline) return [];
        offline = true;
        return [{ type: "NETWORK_DISCONNECTED", metadata: { reasonCode: type === "connectivity.lost" ? "Timeout" : "ConnectionLost" } }];
      }
      case "connectivity.restored": {
        if (!offline) return [];
        offline = false;
        return [{ type: "NETWORK_RECONNECTED", metadata: {} }];
      }
      case "surface.blocked": {
        const kind = metadata.kind ?? "";
        if (kind in clipboard) return [{ type: clipboard[kind as keyof typeof clipboard], metadata: { outcome: "Blocked" } }];
        const shortcut = shortcuts[kind];
        return shortcut ? [{ type: "KEY_SHORTCUT_USED", metadata: { shortcut, outcome: "Blocked" } }] : [];
      }
      case "process.changed": {
        // Only a definite verdict says which listed applications run; an uncertain one changes nothing.
        if (metadata.verdict !== "forbidden" && metadata.verdict !== "compliant") return [];
        const now = new Set((metadata.applications ?? "").split(",").map(name => name.trim()).filter(name => PROCESS_NAME.test(name)));
        const signals: ActivitySignal[] = [
          ...[...now].filter(name => !running.has(name)).map((name): ActivitySignal => ({ type: "MONITORED_APP_STARTED", metadata: app(name) })),
          ...[...running].filter(name => !now.has(name)).map((name): ActivitySignal => ({ type: "MONITORED_APP_STOPPED", metadata: app(name) })),
        ];
        running = now;
        return signals;
      }
      default: return [];
    }
  };
}
