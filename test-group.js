const { _electron } = require('playwright-core');
const { PeerServer } = require('peer');
const fs = require('fs');
const errs = [], sleep = (ms) => new Promise((r) => setTimeout(r, ms)), step = (s) => console.log('ok:', s);
const must = (c, m) => { if (!c) { console.log('FAIL:', m); console.log(errs.filter((e) => !/ERR_|peerjs\.com|WebSocket/.test(e))); process.exit(1); } else step(m); };
(async () => {
  PeerServer({ port: 9000, path: '/', host: '127.0.0.1' });
  async function launch(n, fresh) {
    const dir = '/tmp/g' + n;
    if (fresh) { fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(dir + '/prefs.json', JSON.stringify({ tray: false, downloadDir: dir + '/dl' })); }
    const app = await _electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox', '--user-data-dir=' + dir, '--use-fake-device-for-media-stream', '--no-proxy-server'] });
    const p = await app.firstWindow();
    p.on('pageerror', (e) => errs.push(n + ': ' + e.stack));
    await p.waitForLoadState();
    await p.waitForFunction(() => typeof cfg !== 'undefined' && cfg);
    if (fresh) await p.evaluate((n) => { Object.assign(cfg, { name: n, server: 'http://127.0.0.1:9000/' }); renderMe(); restartPeer(); }, n);
    await p.waitForFunction(() => document.getElementById('netState').classList.contains('on'));
    return { app, p, id: await p.textContent('#myId') };
  }
  const a = await launch('Anna', true), b = await launch('Boris', true); let c = await launch('Clara', true);
  const say = async (x, t) => { await x.p.fill('#text', t); await x.p.press('#text', 'Enter'); };
  for (const x of [b, c]) {
    await a.p.fill('#addId', x.id); await a.p.click('#addForm button');
    await a.p.waitForFunction((id) => peerState.textContent.startsWith('в сети'), x.id);
    await say(a, 'привет'); await x.p.waitForSelector('#contacts li'); await x.p.click('#contacts li'); await x.p.click('#btnAccept');
  }
  step('контакты');
  const gkey = await a.p.evaluate(([b, c]) => { createGroup('Команда', [b, c]); return Object.keys(contacts).find((k) => contacts[k].group); }, [b.id, c.id]);
  await b.p.waitForSelector('#contacts li:has-text("Команда")'); await c.p.waitForSelector('#contacts li:has-text("Команда")');
  step('приглашение дошло обоим');
  await say(a, 'всем привет');
  for (const x of [b, c]) { await x.p.click('#contacts li:has-text("Команда")'); await x.p.waitForSelector('.msg:has-text("всем привет")'); }
  step('сообщение владельца дошло обоим');
  await say(b, 'ответ от Бориса');
  await a.p.waitForSelector('.msg:has-text("ответ от Бориса")'); await c.p.waitForSelector('.msg:has-text("ответ от Бориса")');
  const who = await c.p.evaluate(() => [...document.querySelectorAll('.msg')].find((m) => m.textContent.includes('ответ от Бориса')).dataset.who);
  must(who === 'Boris', 'имя автора видно у участников: ' + who);
  must(await a.p.evaluate(() => peerState.textContent), 'шапка группы');
  console.log(await a.p.evaluate(() => peerState.textContent));
  // участник не в сети: сообщение ждёт в очереди
  await c.app.close(); await sleep(1500);
  await say(a, 'для Клары позже');
  await b.p.waitForSelector('.msg:has-text("для Клары позже")');
  c = await launch('Clara', false);
  await c.p.click('#contacts li:has-text("Команда")');
  await c.p.waitForSelector('.msg:has-text("для Клары позже")', { timeout: 30000 });
  step('очередь: сообщение дошло после возвращения участника');
  // состав: владелец убирает Клару
  await a.p.evaluate(([gk, b]) => updateGroup(gk, 'Команда 2', [b]), [gkey, b.id]);
  await b.p.waitForSelector('#contacts li:has-text("Команда 2")');
  await c.p.waitForFunction(() => ![...document.querySelectorAll('#contacts li')].some((l) => l.textContent.includes('Команда')), null, { timeout: 15000 });
  step('владелец переименовал группу и убрал участника');
  // чужой не владелец не может менять состав
  await b.p.evaluate(() => { const k = Object.keys(contacts).find((k) => contacts[k].group); updateGroup(k, 'взлом', []); });
  await sleep(1500);
  must(await a.p.evaluate(() => Object.values(contacts).find((g) => g.group).name) === 'Команда 2', 'не владелец состав не меняет');
  // выход
  await b.p.evaluate(() => { const k = Object.keys(contacts).find((k) => contacts[k].group); contacts[k].members.forEach((m) => send(m, { t: 'gleave', gid: contacts[k].gid })); });
  await a.p.waitForSelector('.msg:has-text("вышел из группы")');
  step('выход участника виден в группе');
  console.log('ошибки', errs.filter((e) => !/ERR_|peerjs\.com|WebSocket/.test(e)));
  for (const x of [a, b, c]) await x.app.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
