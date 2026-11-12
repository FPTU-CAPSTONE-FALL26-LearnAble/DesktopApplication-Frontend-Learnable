import { screen } from "electron";
import type { DisplaySource, PhysicalTopology } from "./observer";

/** Logical displays and change events from Electron; physical topology comes from a separate provider. */
export function createElectronDisplaySource(physical: () => Promise<PhysicalTopology | undefined>): DisplaySource {
  return {
    logical: () => screen.getAllDisplays().map(display => ({ id: display.id, width: display.size.width, height: display.size.height })),
    physical,
    subscribe(listener) {
      const on = () => listener();
      screen.on("display-added", on);
      screen.on("display-removed", on);
      screen.on("display-metrics-changed", on);
      return () => {
        screen.removeListener("display-added", on);
        screen.removeListener("display-removed", on);
        screen.removeListener("display-metrics-changed", on);
      };
    },
  };
}
