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
  // звонок от незнакомого отклоняется
  await a.p.click('#btnAudio'); await a.p.waitForSelector('#call', { state: 'hidden' });
  await b.p.click('#contacts li'); await b.p.click('#btnAccept'); step('незнакомый звонок отклонён');
  await a.p.waitForFunction(() => !document.body.classList.contains('incall'));
  await a.p.fill('#text', 'Привет'); await a.p.press('#text', 'Enter');
  await a.p.waitForFunction(() => [...document.querySelectorAll('.msg time')].some((t) => t.querySelector('.st.delivered, .st.read')));
  step('сообщение доставлено');
  await a.p.setInputFiles('#file', { name: 'отчёт.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(3e6, 7) });
  await b.p.waitForSelector('.msg button:text("Показать в папке")', { timeout: 30000 });
  if (!fs.readFileSync('/tmp/vBoris/dl/отчёт.bin').equals(Buffer.alloc(3e6, 7))) throw new Error('file differs');
  step('файл 3 МБ сохранён на диск без искажений');
  await b.p.evaluate(() => (cfg.autoFile = false));
  await a.p.setInputFiles('#file', { name: 'ask.txt', mimeType: 'text/plain', buffer: Buffer.from('abc') });
  await b.p.click('.msg button:text("Принять")'); await sleep(1500);
  if (fs.readFileSync('/tmp/vBoris/dl/ask.txt', 'utf8') !== 'abc') throw new Error('manual accept');
  step('приём файла по кнопке');
  await a.p.click('#btnVoice'); await sleep(1500); await a.p.click('#btnVoice');
  await b.p.click('.msg:has-text("Голосовое") button:text("Принять")');
  await b.p.waitForSelector('.msg audio'); step('голосовое сообщение');
  // отправка позже и пароль
  await b.p.evaluate(() => native.setPassword('secret123', serialize()));
  await b.app.close(); await sleep(1500);
  await a.p.evaluate(() => Object.values(conns).flat().forEach((c) => c.close()));
  await a.p.fill('#text', 'пока тебя нет'); await a.p.press('#text', 'Enter');
  await a.p.waitForSelector('.msg .failed, .msg time .st.sending', { state: 'attached' });
  const raw = fs.readFileSync('/tmp/vBoris/data.bin', 'utf8');
  if (!raw.includes('"mode":"pass"') || raw.includes('Привет')) throw new Error('not encrypted');
  b = await launch('Boris', false, 'secret123');
  await b.p.click('#contacts li');
  await b.p.waitForSelector('.msg:has-text("пока тебя нет")', { timeout: 40000 });
  step('пароль, шифрование и досылка сообщения после перезапуска');
  await a.p.waitForFunction(() => isOnline(current));
  await a.p.click('#btnVideo'); await b.p.click('#ringYes');
  const playing = (p, s) => p.waitForFunction((s) => { const v = document.querySelector(s); return v.videoWidth > 2 && v.currentTime > 0.5; }, s, { timeout: 20000 });
  await playing(a.p, '#rCam'); await playing(b.p, '#rCam'); step('видеозвонок');
  await a.p.click('#cScreen'); await a.p.click('#sources button >> nth=0');
  await playing(b.p, '#rScreen'); step('экран + камера');
  await a.p.click('#cRec'); await b.p.waitForSelector('#recPeer'); step('пометка о записи у собеседника');
  await b.p.click('#cStats'); await sleep(5000);
  console.log(await b.p.textContent('#stats'));
  await b.p.click('#cShot'); await sleep(800);
  await b.p.screenshot({ path: '/tmp/b.png' });
  await a.p.click('#cRec'); await sleep(1500);
  const rec = fs.readdirSync('/tmp/vAnna/dl/Записи'); console.log('запись', rec, fs.statSync('/tmp/vAnna/dl/Записи/' + rec[0]).size);
  console.log('снимки', fs.readdirSync('/tmp/vBoris/dl/Снимки'));
  // громкость
  await b.p.click('#stage', { button: 'right', position: { x: 300, y: 120 } });
  await b.p.waitForSelector('.menu input[type=range]');
  await b.p.$eval('.menu input[type=range] >> nth=1', (r) => { r.value = 400; r.oninput(); }).catch(async () => b.p.evaluate(() => { const r = document.querySelectorAll('.menu input')[1]; r.value = 400; r.oninput(); }));
  const level = await b.p.evaluate(async () => {
    const ac = new AudioContext(), an = ac.createAnalyser(), buf = new Float32Array(2048);
    ac.createMediaStreamSource(rOut.srcObject).connect(an); let max = 0;
    for (let i = 0; i < 30; i++) { await new Promise((r) => setTimeout(r, 100)); an.getFloatTimeDomainData(buf); for (const v of buf) max = Math.max(max, Math.abs(v)); }
    return [max, audio.gain.voice.gain.value, rOut.paused, rVoice.muted];
  });
  console.log('звук [пик, усиление, пауза, исходный приглушён]', level);
  if (!(level[0] > 0.02)) throw new Error('нет звука');
  await b.p.keyboard.press('Escape');
  // камеры: свернуть, отдельное окно, отключить
  await b.p.hover('#rCamBox'); await b.p.click('#rCamBox [data-act=min]'); await b.p.waitForSelector('#rCamBox', { state: 'hidden' });
  await b.p.click('#chips button'); await b.p.waitForSelector('#rCamBox');
  await b.p.hover('#rCamBox'); await b.p.click('#rCamBox [data-act=pop]'); await sleep(1500);
  console.log('окна у зрителя', b.app.windows().length);
  const pop = b.app.windows()[1]; await pop.waitForFunction(() => document.querySelector('video')?.videoWidth > 2);
  await pop.click('button').catch(() => {}); await b.p.waitForSelector('#rCamBox');
  step('камеры: свернуть, отдельное окно, вернуть');
  // файл и вставка из буфера во время звонка
  await b.p.evaluate(() => (cfg.autoFile = true));
  await b.p.click('#cChat'); await a.p.click('#cChat');
  await a.p.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(2.5e6).fill(3)], 'image.png', { type: 'image/png' })); document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, cancelable: true })); });
  await a.p.click('#askYes');
  await a.p.waitForSelector('.msg:has-text("screenshot-") >> text=доставлен', { timeout: 40000 });
  step('снимок из буфера доставлен во время звонка');
  await a.p.screenshot({ path: '/tmp/a.png' });
  // обрыв во время передачи
  fs.writeFileSync('/tmp/big.bin', Buffer.alloc(19e6, 5)); await a.p.setInputFiles('#file', '/tmp/big.bin');
  await b.p.waitForFunction(() => Object.values(incoming).some((f) => f.got > 2e6), null, { polling: 20 });
  await a.p.evaluate(() => Object.values(conns).flat().forEach((c) => c.close()));
  await a.p.waitForSelector('.msg:has-text("big.bin") >> text=доставлен', { timeout: 60000 });
  if (!fs.readFileSync('/tmp/vBoris/dl/big.bin').equals(Buffer.alloc(19e6, 5))) throw new Error('big differs');
  step('докачка после обрыва, файл цел');
  // ответ, правка, удаление, пересылка
  await a.p.fill('#text', 'черновик'); await a.p.press('#text', 'Enter'); await b.p.waitForSelector('.msg:has-text("черновик")');
  await b.p.click('.msg:has-text("черновик")', { button: 'right' }); await b.p.click('.menu button:has-text("Ответить")');
  await b.p.fill('#text', 'вижу'); await b.p.press('#text', 'Enter'); await a.p.waitForSelector('.msg:has-text("вижу") .quote');
  await a.p.click('.msg.out:has-text("черновик") >> nth=0', { button: 'right' }); await a.p.click('.menu button:has-text("Изменить")');
  await a.p.fill('#text', 'чистовик'); await a.p.press('#text', 'Enter'); await b.p.waitForSelector('.msg:has-text("чистовик") >> text=изменено');
  await a.p.click('.msg.out:has-text("чистовик") >> nth=0', { button: 'right' }); await a.p.click('.menu button:has-text("Удалить у всех")'); await a.p.click('#askYes');
  await b.p.waitForFunction(() => !contacts[current].log.some((m) => !m.out && m.text === 'чистовик'));
  await a.p.click('.msg:has-text("вижу")', { button: 'right' }); await a.p.click('.menu button:has-text("Переслать")'); await a.p.click('.menu button:has-text("Boris")');
  await b.p.waitForSelector('.msg:has-text("переслано")');
  step('ответ, изменение, удаление, пересылка');
  // меню контакта
  await a.p.evaluate(() => contactMenu(current, 200, 200)); await a.p.screenshot({ path: '/tmp/menu.png' });
  await a.p.click('.menu button:has-text("Переподключить")'); await sleep(3000);
  console.log('после переподключения в сети:', await a.p.evaluate(() => isOnline(current)));
  await a.p.click('#cEnd'); await b.p.waitForSelector('#call', { state: 'hidden' }); step('завершение');
  await b.p.evaluate(() => document.getElementById('btnSettings').click());
  for (const t of ['profile', 'audio', 'video', 'security']) { await b.p.click(`[data-tab=${t}]`); await sleep(1200); await b.p.screenshot({ path: `/tmp/s-${t}.png` }); }
  await b.p.click('[data-tab=chat]'); await b.p.check('#sAutoReplyOn'); await b.p.click('#sSave');
  await a.p.fill('#text', 'ты тут?'); await a.p.press('#text', 'Enter');
  await a.p.waitForSelector('.msg:has-text("Сейчас не могу ответить")'); step('настройки и автоответ');
  // резервная копия
  await a.app.evaluate(({ dialog }) => { dialog.showSaveDialog = async () => ({ filePath: '/tmp/vAnna/x.pbk' }); dialog.showOpenDialog = async () => ({ filePaths: ['/tmp/vAnna/x.pbk'] }); });
  const r = await a.p.evaluate(async () => { await native.backupExport('backup1', serialize()); const good = await native.backupImport('backup1'), bad = await native.backupImport('nope00'); return [JSON.parse(good.data).id === myId, bad.error]; });
  console.log('копия', r);
  console.log('ошибки:', errs);
  await a.app.close(); await b.app.close(); process.exit(0);
})().catch((e) => { console.error(e.message); console.log(errs); process.exit(1); });
