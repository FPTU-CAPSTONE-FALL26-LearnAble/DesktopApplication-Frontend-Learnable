import { app } from "electron";
import path from "node:path";
import { startDesktopShell } from "./desktop-shell/lifecycle";
import { getMainWindow, getRendererUrl } from "./desktop-shell/window";
import { createTokenVault } from "./secure-storage/tokenVault";
import { registerTokenHandlers } from "./secure-storage/ipc";
startDesktopShell(() => {
  const vault = createTokenVault({ filePath: path.join(app.getPath("userData"), "auth-token.enc") });
  registerTokenHandlers(vault, getMainWindow, getRendererUrl());
});
