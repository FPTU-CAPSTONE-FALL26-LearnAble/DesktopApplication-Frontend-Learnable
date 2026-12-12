/**
 * Vietnamese desktop copy: the same shape as `desktop` in `desktop.ts`, shown once the student chooses Tiếng Việt.
 *
 * A namespace that still points at the English object is not translated yet; `desktop.vi.test.ts` lists the
 * ones that are. Use the words the web app uses (`src/renderer/shared/strings/vi-VN.ts`) so the two apps read alike.
 */
import type { Catalog } from "@shared/strings/catalog-type";
import { desktop } from "@shared/strings/desktop";

export type DesktopStrings = typeof desktop;

export const desktopVi: Catalog<DesktopStrings> = {
  testDay: desktop.testDay,
  deviceCheck: desktop.deviceCheck,
  examPlayer: desktop.examPlayer,
  accessibilityPanel: desktop.accessibilityPanel,
  boot: desktop.boot,
  preflight: desktop.preflight,
  examEntry: desktop.examEntry,
  suspension: desktop.suspension,
  signInAgain: desktop.signInAgain,
  serviceConnectivity: desktop.serviceConnectivity,
  blockedResource: desktop.blockedResource,
  demoRecovery: desktop.demoRecovery,
  readAloud: desktop.readAloud,
  readAloudControl: desktop.readAloudControl,
  deviceProtection: desktop.deviceProtection,
};
