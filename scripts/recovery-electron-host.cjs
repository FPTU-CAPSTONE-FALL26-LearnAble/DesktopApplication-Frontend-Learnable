// Disposable, restriction-free acceptance host. Never loaded by the application.
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..');
app.setAppPath(root);
app.whenReady().then(async () => {
  const { launchWatchdog } = await import(pathToFileURL(path.join(root, 'out/recovery-acceptance/watchdog.mjs')).href);
  const mode = process.argv[2];
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true } });
  await win.loadURL('data:text/html,<h1>Owned recovery acceptance session</h1>');
  const dog = await launchWatchdog(win.webContents, () => { console.log('RELEASE watchdog-failed'); app.exit(0); }, () => { console.log('RELEASE demo-limit'); app.exit(0); });
  console.log('ARMED ' + process.pid);
  if (mode === 'main-hang') { while (true) {} }
  if (mode === 'renderer-hang') void win.webContents.executeJavaScript('while(true){}');
  if (mode === 'fixed-limit') console.log('HEALTHY UNTIL FIXED LIMIT');
  if (mode === 'release') { dog.release(); dog.release(); console.log('RELEASE emergency-exit'); app.exit(0); }
});
