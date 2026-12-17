// имена файлов с кириллицей: в системе без UTF-8 браузер их не откроет — перезапускаемся с нужной локалью
if (!/utf-?8/i.test(process.env.LC_ALL || process.env.LANG || '')) {
  const r = require('child_process').spawnSync(process.execPath, process.argv.slice(1), { stdio: 'inherit', env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  process.exit(r.status ?? 1);
}
// недостающие файлы для проверки создаются сами
{
  const fs_ = require('fs'), dir = '/tmp/att/'; fs_.mkdirSync(dir, { recursive: true });
  if (!fs_.existsSync(dir + 'заметки.txt')) fs_.writeFileSync(dir + 'заметки.txt', 'Заметки для проверки\nвторая строка\n');
}
const { _electron } = require('playwright-core');
const { PeerServer } = require('peer');
const fs = require('fs');
const errs = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  PeerServer({ port: 9000, path: '/', host: '127.0.0.1' });
  async function launch(n, fresh, pass) {
    const dir = '/tmp/v' + n;
    if (fresh) { fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(dir + '/prefs.json', JSON.stringify({ tray: false, downloadDir: dir + '/dl' })); }
    const app = await _electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox', '--user-data-dir=' + dir, '--use-fake-device-for-media-stream', '--no-proxy-server'] });
    const p = await app.firstWindow();
    p.on('pageerror', (e) => errs.push(n + ': ' + e.stack));
    p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('0.peerjs.com')) errs.push(n + ': ' + m.text()); });
    await p.waitForLoadState();
    if (pass) { await p.fill('#lockPass', 'bad'); await p.click('#lockOk'); await p.waitForFunction(() => lockErr.textContent); await p.fill('#lockPass', pass); await p.click('#lockOk'); }
    await p.waitForFunction(() => typeof cfg !== 'undefined' && cfg);
    if (fresh) {
      await p.evaluate((n) => { Object.assign(cfg, { name: n, server: 'http://127.0.0.1:9000/' }); renderMe(); restartPeer(); }, n);
    }
    await p.waitForFunction(() => document.getElementById('netState').classList.contains('on'));
    return { app, p, id: await p.textContent('#myId') };
  }
  const a = await launch('Anna', true); let b = await launch('Boris', true);
  const step = (s) => console.log('ok:', s);
  await a.p.fill('#addId', b.id); await a.p.click('#addForm button');
  await a.p.waitForFunction(() => peerState.textContent.startsWith('в сети'));
  await a.p.fill('#text', 'привет'); await a.p.press('#text', 'Enter');
  await b.p.waitForSelector('#contacts li'); await b.p.click('#contacts li'); await b.p.click('#btnAccept');
  const files = ['фото.jpg', 'second.png', 'clip.webm', 'clip.mp4', 'doc.pdf', 'заметки.txt', 'archive.zip'].map((f) => '/tmp/att/' + f);
  await a.p.setInputFiles('#file', files);
  await b.p.waitForFunction((n) => contacts[current].log.filter((m) => m.fname && m.path && !m.xfer).length === n, files.length, { timeout: 40000 }).catch(async () => { for (const x of [a, b]) console.log(await x.p.evaluate(() => [logs.slice(-6), contacts[current].log.map((m) => [m.fname, m.text, !!m.path, m.xfer])])); console.log(errs); process.exit(1); });
  await a.p.waitForFunction((n) => contacts[current].log.filter((m) => m.out && m.fname && !m.xfer).length === n, files.length);
  const info = await b.p.evaluate(() => contacts[current].log.filter((m) => m.fname).map((m) => [m.fname, m.kind, m.size, m.thumb?.length, m.dur]));
  console.log(info);
  console.log('пути отправителя', await a.p.evaluate(() => contacts[current].log.filter((m) => m.fname).map((m) => m.path)));
  await sleep(800); await b.p.screenshot({ path: '/tmp/att/feed.png' });
  step('получено, миниатюры');
  const body = () => b.p.evaluate(() => { const e = vBody.firstElementChild; return [vName.textContent, e?.tagName, e?.naturalWidth || e?.videoWidth || 0, e?.tagName === 'PRE' ? e.textContent.slice(0, 40) : '']; });
  await b.p.click('.msg:has([alt="фото.jpg"]) .att'); await sleep(700); console.log(await body());
  await b.p.mouse.move(600, 420); await b.p.mouse.wheel(0, -400); await sleep(200);
  console.log('масштаб', await b.p.evaluate(() => vBody.firstElementChild.style.transform));
  await b.p.mouse.dblclick(600, 420); console.log('после двойного щелчка', await b.p.evaluate(() => vBody.firstElementChild.style.transform));
  await b.p.screenshot({ path: '/tmp/att/img.png' });
  for (const name of ['second', 'webm', 'mp4', 'pdf', 'txt', 'zip']) {
    await b.p.evaluate(() => viewer.focus()); await b.p.click('#vNext'); await sleep(name === 'pdf' ? 3500 : 1200);
    console.log(name, await body(), name.startsWith('w') || name === 'mp4' ? await b.p.evaluate(() => [vBody.querySelector('video')?.currentTime > 0.3, vBody.querySelector('video')?.error?.code]) : '');
    if (['pdf', 'txt', 'zip', 'mp4'].includes(name)) await b.p.screenshot({ path: `/tmp/att/${name}.png` });
  }
  await b.p.keyboard.press('ArrowLeft'); await sleep(500); console.log('стрелка назад:', (await body())[0]);
  await b.p.keyboard.press('Escape'); await b.p.waitForSelector('#viewer', { state: 'hidden' });
  await b.p.click('.msg:has-text("second.png") .att'); await sleep(300); await b.p.mouse.click(120, 400); await b.p.waitForSelector('#viewer', { state: 'hidden' });
  step('просмотрщик: фото, видео, pdf, текст, прочее, закрытие');
  // сохранение через диалог Windows
  await b.app.evaluate(({ session }) => { session.defaultSession.on('will-download', (_e, item) => { item.setSavePath('/tmp/att/saved_' + item.getFilename()); }); });
  await b.p.click('.msg:has-text("archive.zip") .att'); await b.p.click('#vBody button'); await sleep(1500); await b.p.click('#vClose');
  console.log('скачано', require('fs').existsSync('/tmp/att/saved_archive.zip'));
  // ручной приём из просмотрщика
  await b.p.evaluate(() => (cfg.autoFile = false));
  require('fs').copyFileSync('/tmp/att/фото.jpg', '/tmp/att/later.jpg');
  await a.p.setInputFiles('#file', '/tmp/att/later.jpg'); await b.p.waitForSelector('.msg:has-text("later.jpg") .att img'); await sleep(500);
  console.log('до приёма:', await b.p.textContent('.msg:has-text("later.jpg") .prog'));
  await b.p.click('.msg:has-text("later.jpg") .att'); await b.p.waitForSelector('#vBody img.zoom', { timeout: 15000 });
  await b.p.click('#vClose'); step('загрузка по щелчку и открытие');
  // пересылка назад и проверка после перезапуска
  await b.p.evaluate(() => flush()); await a.p.evaluate(() => flush());
  await a.app.close(); const a2 = await launch('Anna', false);
  await a2.p.click('#contacts li'); await sleep(800);
  await a2.p.click('.msg:has-text("фото.jpg") .att'); await sleep(800);
  console.log('после перезапуска у отправителя', await a2.p.evaluate(() => vBody.firstElementChild?.naturalWidth));
  await a2.p.click('#vClose');
  await a2.p.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array([1, 2, 3])], 'mem.bin')); window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, cancelable: true })); }); await sleep(800);
  console.log('копия без пути', await a2.p.evaluate(() => contacts[current].log.at(-1).path));
  console.log('чужой путь читается?', await a2.p.evaluate(async () => !!(await native.fileRead('/etc/hostname'))));
  console.log('ошибки:', errs);
  await a2.app.close(); await b.app.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
