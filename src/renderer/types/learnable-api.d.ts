import type { LearnableApi } from "@shared/contracts/desktop-api";
declare global {
  interface Window {
    /** Absent in jsdom and explicit browser demos. Never expose raw IPC. */
    learnable?: LearnableApi;
  }
}
