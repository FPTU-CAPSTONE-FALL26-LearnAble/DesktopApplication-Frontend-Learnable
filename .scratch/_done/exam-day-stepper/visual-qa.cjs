const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
  const results = [];
  for (const width of [320]) for (const scale of [200]) for (const dark of [false]) for (const step of ['checkIn']) {
    win.setContentSize(width, 831);
    await win.loadURL(`http://127.0.0.1:4327/stepper-preview.html?step=${step}&scale=${scale}&dark=${dark}`);
    await win.webContents.executeJavaScript('document.fonts.ready');
    await new Promise(resolve => setTimeout(resolve, 120));
    const metrics = await win.webContents.executeJavaScript(`(() => {
      const nav = document.querySelector('.exam-stepper');
      const rect = el => { const r = el.getBoundingClientRect(); return { x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom }; };
      const labels = [...nav.querySelectorAll('.exam-stepper__label')];
      const markers = [...nav.querySelectorAll('.exam-stepper__marker')];
      const out = labels.filter(el => el.scrollWidth > el.clientWidth + 1 || rect(el).right > innerWidth + 1);
      return { overflowingElements:[...document.querySelectorAll('body *')].filter(el=>rect(el).right>innerWidth+1 || el.scrollWidth > el.clientWidth + 1).map(el=>({tag:el.tagName,text:el.textContent.slice(0,80),rect:rect(el)})), overflow: document.documentElement.scrollWidth > innerWidth, clippedLabels: out.length, nav:rect(nav), marker:rect(markers[2]), label:rect(labels[2]), colors:{ marker:getComputedStyle(markers[2]).color, fill:getComputedStyle(markers[2]).backgroundColor, label:getComputedStyle(labels[2]).color, background:getComputedStyle(nav).backgroundColor }, identity:rect(document.querySelector('header > div')) };
    })()`);
    const name = `${width}-${scale}-${dark ? 'dark' : 'light'}-${step}`;
    results.push({ name, ...metrics });
    if (width === 1268 && scale === 100 || step === 'checkIn') {
      fs.writeFileSync(path.join(__dirname, `${name}.png`), (await win.capturePage()).toPNG());
    }
  }
  fs.writeFileSync(path.join(__dirname, 'narrow-diagnostic.json'), JSON.stringify(results, null, 2));
  console.log(JSON.stringify({ cases:results.length, issues:results.filter(r => r.overflow || r.clippedLabels) }));
  app.quit();
}).catch(err => { console.error(err); app.exit(1); });

