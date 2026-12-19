const { _electron } = require('playwright-core');
const { PeerServer } = require('peer');
const fs = require('fs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  PeerServer({ port: 9000, path: '/', host: '127.0.0.1' });
  async function launch(n) {
    const dir = '/tmp/s' + n; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(dir + '/prefs.json', JSON.stringify({ tray: false, downloadDir: dir + '/dl' }));
    const app = await _electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox', '--user-data-dir=' + dir, '--no-proxy-server'] });
    const p = await app.firstWindow(); await p.waitForLoadState(); await p.waitForFunction(() => typeof cfg !== 'undefined' && cfg);
    await p.evaluate((n) => { Object.assign(cfg, { name: n, server: 'http://127.0.0.1:9000/' }); renderMe(); restartPeer(); }, n);
    await p.waitForFunction(() => document.getElementById('netState').classList.contains('on'));
    return { app, p, id: await p.textContent('#myId') };
  }
  const a = await launch('Anna'), b = await launch('Boris');
  await a.p.fill('#addId', b.id); await a.p.click('#addForm button');
  await a.p.waitForFunction(() => peerState.textContent.startsWith('в сети'));
  await a.p.fill('#text', 'привет'); await a.p.press('#text', 'Enter');
  await b.p.waitForSelector('#contacts li'); await b.p.click('#contacts li'); await b.p.click('#btnAccept');
  await sleep(1500);
  const ca = await a.p.evaluate(() => safetyCode(current)), cb = await b.p.evaluate(() => safetyCode(current));
  console.log(ca, '|', cb);
  const ok = ca && ca === cb && /^(\d{5} ){5}\d{5}$/.test(ca);
  console.log(ok ? 'ok: коды у обоих совпали' : 'FAIL');
  const keep = await a.p.evaluate(() => typeof showSafety === 'function' && showSafety.toString().includes('localDescription'));
  console.log(keep ? 'ok: показ кода в звонке не затронут' : 'FAIL: showSafety звонка перекрыт');
  const menu = await a.p.evaluate(async () => { let t = []; const o = openMenu; openMenu = (x, y, items) => { t = items.map((i) => i.text); }; contactMenu(current, 5, 5); openMenu = o; return t; });
  console.log(menu.some((t) => /Код безопасности/.test(t)) ? 'ok: пункт в меню контакта' : 'FAIL меню ' + menu);
  await a.app.close(); await b.app.close(); process.exit(ok && keep ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
