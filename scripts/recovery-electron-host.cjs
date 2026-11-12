// Disposable owned acceptance host. Never loaded by the application.
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..');
app.setAppPath(root);
app.whenReady().then(async () => {
  const { launchWatchdog } = await import(pathToFileURL(path.join(root, 'out/recovery-acceptance/watchdog.mjs')).href);
  const mode = process.argv[2];
  const restricted = process.argv.includes('--window-restrictions');
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true } });
  await win.loadURL('data:text/html,<h1>Owned recovery acceptance session</h1>');
  let undo = () => {};
  const release = reason => {
    undo();
    if (restricted && (!win.isClosable() || !win.isResizable() || !win.isMinimizable() || win.isFullScreen())) { console.error('CONTROLS NOT RESTORED'); app.exit(1); return; }
    console.log('RELEASE ' + reason + ' CONTROLS RESTORED'); app.exit(0);
  };
  const dog = await launchWatchdog(win.webContents, () => release('watchdog-failed'), () => release('demo-limit'));
  if (restricted) {
    const { acquireWindowControls } = await import(pathToFileURL(path.join(root, 'out/recovery-acceptance/window-controls.mjs')).href);
    if (mode === 'partial-rollback' || mode === 'arming-exit') {
      const cancel = new AbortController();
      if (mode === 'partial-rollback') {
        const original = win.setResizable.bind(win);
        win.setResizable = value => { original(value); if (!value) throw new Error('Injected OS acquisition failure'); };
      }
      const pending = acquireWindowControls(win, () => {}, () => {}, cancel.signal);
      if (mode === 'arming-exit') cancel.abort();
      let rejected = false;
      try { await pending; } catch { rejected = true; }
      if (!rejected || !win.isClosable() || !win.isResizable() || !win.isMinimizable() || win.isFullScreen()) { console.error('PARTIAL ROLLBACK FAILED'); app.exit(1); return; }
      console.log('CONTROLS ROLLBACK VERIFIED\nARMED ' + process.pid);
      dog.release(); release(mode); return;
    }
    undo = await acquireWindowControls(win, () => release('control-failure'), () => {});
    if (!win.isFullScreen() || !win.isAlwaysOnTop() || win.isClosable() || win.isResizable() || win.isMinimizable()) { app.exit(1); return; }
    console.log('CONTROLS ACTIVE');
  }
  console.log('ARMED ' + process.pid);
  if (mode === 'main-hang') { while (true) {} }
  if (mode === 'renderer-hang') void win.webContents.executeJavaScript('while(true){}');
  if (mode === 'fixed-limit') console.log('HEALTHY UNTIL FIXED LIMIT');
  if (mode === 'release') { undo(); undo(); dog.release(); dog.release(); release('emergency-exit'); }
});
