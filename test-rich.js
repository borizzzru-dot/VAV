const { _electron } = require('/root/pryamo/node_modules/playwright-core');
const { PeerServer } = require('/root/pryamo/node_modules/peer');
const fs = require('fs'), crypto = require('crypto');
const errs = [], sleep = (ms) => new Promise((r) => setTimeout(r, ms)), step = (s) => console.log('ok:', s);
const must = (c, m) => { if (!c) { console.log('FAIL:', m); console.log(errs); process.exit(1); } else step(m); };
(async () => {
  PeerServer({ port: 9000, path: '/', host: '127.0.0.1' });
  async function launch(n) {
    const dir = '/tmp/x' + n; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(dir + '/prefs.json', JSON.stringify({ tray: false, downloadDir: dir + '/dl' }));
    const app = await _electron.launch({ cwd: '/home/claude/vav', executablePath: require('/root/pryamo/node_modules/electron'), args: ['.', '--no-sandbox', '--user-data-dir=' + dir, '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--no-proxy-server'] });
    const p = await app.firstWindow();
    p.on('pageerror', (e) => errs.push(n + ': ' + e.stack));
    p.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('peerjs.com')) errs.push(n + ': ' + m.text()); });
    return { app, p };
  }
  const a = await launch('rt'); const p = a.p; await sleep(2500);
  const r = await p.evaluate(async () => {
    const id = 'abcd-efgh-ijkl'; ensureContact(id); contacts[id].name = 'Тест'; current = id;
    addLog(id, { mid: 'm1', text: 'Привет **жирный** и __курсив__ ~~не~~ `код` ||секрет|| <img src=x onerror="window.pwn=1"> https://example.com/a?b=1, конец' });
    addLog(id, { mid: 'm2', text: 'javascript:alert(1) и ftp://x.y [x](javascript:1)' });
    select(id); await new Promise((r) => setTimeout(r, 300));
    const box = $('messages'), q = (s) => box.querySelector(s);
    const o = {};
    o.b = q('[data-mid=m1] b')?.textContent; o.i = q('[data-mid=m1] i')?.textContent; o.s = q('[data-mid=m1] s')?.textContent; o.code = q('[data-mid=m1] code')?.textContent;
    o.spoiler = !!q('[data-mid=m1] .spoiler'); o.img = !!box.querySelector('img'); o.pwn = window.pwn === 1;
    o.link = q('[data-mid=m1] a')?.textContent; o.badLinks = box.querySelectorAll('[data-mid=m2] a').length;
    q('[data-mid=m1] .spoiler').click(); o.revealed = !q('[data-mid=m1] .spoiler');
    $('gSearch').value = 'курсив'; renderContacts(); o.search = $('contacts').children.length + ':' + $('contacts').textContent.slice(0, 40);
    $('gSearch').value = 'нетТакого'; renderContacts(); o.none = $('contacts').textContent;
    $('gSearch').value = ''; contacts[id].muted = true; renderContacts(); o.mutedIcon = $('contacts').textContent.includes('🔕');
    return o;
  });
  console.log(JSON.stringify(r));
  must(r.b === 'жирный' && r.i === 'курсив' && r.s === 'не' && r.code === 'код' && r.spoiler && r.revealed, 'оформление текста');
  must(!r.img && !r.pwn, 'чужая разметка в сообщении не выполняется');
  must(r.link === 'https://example.com/a?b=1' && r.badLinks === 0, 'ссылки: только http/https, запятая не входит');
  must(/Тест/.test(r.search) && /Ничего/.test(r.none) && r.mutedIcon, 'поиск по перепискам и тихий чат');
  console.log('errors', errs.filter((e) => !/peerjs|ERR_|Failed to load|WebSocket/.test(e)));
  await a.app.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
