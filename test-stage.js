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
  await a.p.click('#btnVideo'); await b.p.click('#ringYes');
  await b.p.waitForFunction(() => rCam.videoWidth > 2); await sleep(1500);
  const tiles = (x) => x.p.evaluate(() => [tiles.className, tiles.dataset.count, ['rScreenBox', 'rCamBox', 'myCamBox'].filter((i) => !$(i).hidden).map((i) => { const r = $(i).getBoundingClientRect(); return `${i}${$(i).classList.contains('main') ? '*' : ''} ${Math.round(r.width)}x${Math.round(r.height)}`; }).join(', ')]);
  const out = () => a.p.evaluate(() => call.pc.getTransceivers().slice(1, 3).map((t) => { const e = t.sender.getParameters().encodings[0]; return `${Math.round(e.maxBitrate / 1000)}k/${e.scaleResolutionDownBy}`; }));
  console.log('сетка', await tiles(b), 'отдача Анны', await out());
  // показ экрана
  await a.p.click('#cScreen'); await a.p.waitForSelector('#sources button'); await a.p.click('#sources button >> nth=0');
  await b.p.waitForFunction(() => !rScreenBox.hidden && rScreen.videoWidth > 2); await sleep(1500);
  console.log('с экраном', await tiles(b), await out());
  await b.p.screenshot({ path: '/tmp/att/grid.png' });
  await b.p.dblclick('#rScreenBox'); await sleep(1500);
  console.log('крупно экран', await tiles(b), await out(), 'у Анны сетка:', await a.p.evaluate(() => !tiles.classList.contains('spot')));
  await b.p.screenshot({ path: '/tmp/att/spot.png' });
  await b.p.click('#rCamBox'); await sleep(1500);
  console.log('щелчок по миниатюре', await tiles(b), await out());
  await b.p.click('#rCamBox .unspot'); await sleep(800);
  console.log('крестик', (await tiles(b))[0] || 'сетка', 'показ идёт:', await a.p.evaluate(() => !!call.screen));
  await b.p.dblclick('#rScreenBox'); await a.p.click('#cScreen'); await b.p.waitForFunction(() => rScreenBox.hidden); await sleep(500);
  console.log('стоп показа', await tiles(b));
  step('сетка, крупный план, качество, остановка показа');
  // за говорящим
  await a.p.evaluate(async () => { const ac = new AudioContext(), o = ac.createOscillator(), d = ac.createMediaStreamDestination(); o.connect(d); o.start(); await ac.resume(); await setTrack(0, d.stream.getAudioTracks()[0]); });
  await b.p.check('#autoSpot'); await b.p.evaluate(() => (holdUntil = 0)); await b.p.waitForFunction(() => spot === 'cam', null, { timeout: 15000 });
  console.log('за говорящим: крупно', await b.p.evaluate(() => spot)); await b.p.uncheck('#autoSpot'); await b.p.click('#rCamBox .unspot');
  step('крупный план говорящего');
  // боковая панель
  const w = () => b.p.evaluate(() => Math.round(document.querySelector('aside').getBoundingClientRect().width));
  await b.p.click('#sideHide'); await sleep(500); console.log('панель', await w()); await b.p.screenshot({ path: '/tmp/att/tray.png' });
  console.log('Анна не затронута', await a.p.evaluate(() => !document.querySelector('aside').classList.contains('mini')));
  await b.p.click('#tray [data-tray=contacts]'); await sleep(500); console.log('развёрнута', await w());
  await b.p.click('#cMax'); await sleep(500); console.log('только видео', await w(), await b.p.evaluate(() => Math.round(stage.getBoundingClientRect().width)), await b.p.evaluate(() => innerWidth));
  await b.p.screenshot({ path: '/tmp/att/max.png' });
  await b.p.click('#cMax'); await sleep(500); console.log('обратно', await w());
  step('панель и «только видео»');
  // плашка
  await b.p.click('#cMini'); await sleep(1500);
  console.log('плашка', await b.p.evaluate(() => [Math.round($('call').getBoundingClientRect().height), $('chat').offsetParent !== null, miniInfo.textContent]), await out());
  await b.p.fill('#text', 'пишу при свёрнутом'); await b.p.press('#text', 'Enter'); await a.p.waitForSelector('.msg:has-text("пишу при свёрнутом")', { state: 'attached' });
  await b.p.screenshot({ path: '/tmp/att/mini.png' });
  await b.p.click('#cMini'); await sleep(800); console.log('развёрнут', await b.p.isVisible('#stage'), await b.p.isVisible('#chat'), await b.p.evaluate(() => rCam.videoWidth > 2 && !rCam.paused));
  step('свёрнутый звонок');
  // зеркало для собеседника
  await a.p.evaluate(async () => { cfg.mirrorPeer = true; await setTrack(1, call.cam); tune(); });
  await sleep(2500);
  console.log('зеркало', await a.p.evaluate(() => [!!call.mirror, call.pc.getTransceivers()[1].sender.track !== call.cam]), await b.p.evaluate(() => [rCam.videoWidth, rCam.videoHeight]));
  await a.p.evaluate(async () => { cfg.mirrorPeer = false; await setTrack(1, call.cam); });
  console.log('зеркало выключено', await a.p.evaluate(() => [call.mirror, call.pc.getTransceivers()[1].sender.track === call.cam]));
  step('зеркало для собеседника');
  // узкое окно
  await a.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(860, 580)); await sleep(800);
  console.log('кнопки помещаются', await a.p.evaluate(() => [...document.querySelectorAll('.bar button')].every((x) => { const r = x.getBoundingClientRect(); return r.right <= innerWidth && r.bottom <= innerHeight; })));
  await a.p.screenshot({ path: '/tmp/att/narrow.png' });
  await a.p.click('#cEnd'); await b.p.waitForSelector('#call', { state: 'hidden' });
  console.log('после звонка', await b.p.evaluate(() => [document.body.className, miniInfo.textContent, spot]));
  console.log('ошибки:', errs);
  await a.app.close(); await b.app.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
