import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { release, version } from 'node:os';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import electron from 'electron';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'out/recovery-acceptance');
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, 'watchdog.mjs'), ts.transpileModule(fs.readFileSync(path.join(root, 'src/main/demo-recovery/watchdog.ts'), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText);
fs.writeFileSync(path.join(output, 'window-controls.mjs'), ts.transpileModule(fs.readFileSync(path.join(root, 'src/main/lockdown/window-controls.ts'), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText);
const restricted = process.argv.includes('--window-restrictions');
const modes = process.argv.slice(2).filter(arg => arg !== '--window-restrictions');
const results = [];
const hostEnv = { ...process.env };
delete hostEnv.ELECTRON_RUN_AS_NODE;
// Independent owned sentinel: it must survive every client recovery.
const sentinel = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { windowsHide: true, stdio: 'ignore' });
try {
  for (const mode of modes.length ? modes : [...(restricted ? ['partial-rollback', 'arming-exit'] : []), 'release', 'main-hang', 'renderer-hang', 'watchdog-failure', 'fixed-limit']) {
    const started = performance.now();
    let armedAt, text = '';
    const host = spawn(electron, [path.join(root, 'scripts/recovery-electron-host.cjs'), mode, ...(restricted ? ['--window-restrictions'] : [])], { windowsHide: true, env: hostEnv, stdio: ['ignore', 'pipe', 'pipe'] });
    const timeout = setTimeout(() => { host.kill(); }, mode === 'fixed-limit' ? 315000 : 22000);
    host.stdout.on('data', chunk => {
      text += chunk;
      if (!armedAt && text.includes('ARMED ')) {
        armedAt = performance.now();
        if (mode === 'watchdog-failure') {
          // Resolve only this disposable host's direct watchdog child, never by name alone.
          const command = `$child = Get-CimInstance Win32_Process -Filter "ParentProcessId = ${host.pid}" | Where-Object { $_.Name -eq 'LearnAble.DemoWatchdog.exe' }; if (@($child).Count -ne 1) { exit 2 }; Stop-Process -Id $child.ProcessId -Force`;
          spawn('powershell.exe', ['-NoProfile', '-Command', command], { windowsHide: true, stdio: 'ignore' });
        }
      }
    });
    let errors = '';
    host.stderr.on('data', chunk => { if (errors.length < 4000) errors += chunk; });
    const code = await new Promise((resolve, reject) => { host.on('exit', resolve); host.on('error', reject); });
    clearTimeout(timeout);
    const elapsedMs = Math.round(performance.now() - (armedAt ?? started));
    const limit = mode === 'fixed-limit' ? [298000, 305000] : mode.endsWith('hang') ? [9500, 15000] : [0, 10000];
    const mayForceExit = mode.endsWith('hang') || mode === 'fixed-limit';
    const passed = !!armedAt && (!restricted || text.includes('CONTROLS ACTIVE') || text.includes('CONTROLS ROLLBACK VERIFIED')) && elapsedMs >= limit[0] && elapsedMs <= limit[1] && sentinel.exitCode === null && (mayForceExit ? code === 70 || code === 0 : code === 0);
    results.push({ mode, passed, elapsedMs, code, unrelatedSurvived: sentinel.exitCode === null, output: text.trim(), errors });
    console.log(JSON.stringify(results.at(-1)));
  }
} finally { sentinel.kill(); }
fs.writeFileSync(path.join(output, restricted ? 'window-results.json' : 'results.json'), JSON.stringify({ windows: { release: release(), version: version() }, results }, null, 2));
if (results.some(result => !result.passed)) process.exitCode = 1;
