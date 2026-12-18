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
  const a = await launch('ft'); const p = a.p; await sleep(2500);
  const r = await p.evaluate(async () => {
    const o = {}, A = 'aaaa-bbbb-cccc', B = 'dddd-eeee-ffff';
    ensureContact(A); contacts[A].name = 'Анна'; ensureContact(B); contacts[B].name = 'Борис';
    // исчезающие
    contacts[A].ttl = 3600; sendText(A, 'живёт час'); const m = contacts[A].log.at(-1); o.exp = m.exp > Date.now() && m.ttl === 3600 && wireMsg(m).ttl === 3600;
    addLog(A, { mid: 'old', text: 'старое', out: true, exp: Date.now() - 1000 }); sweepExpired(); o.swept = !contacts[A].log.some((x) => x.mid === 'old') && contacts[A].log.some((x) => x.text === 'живёт час');
    o.badTtl = TTLS.includes(5) === false;
    // папки
    cfg.folders = ['Семья']; contacts[A].folder = 'Семья'; cfg.folderSel = 'Семья'; renderContacts();
    o.folder = [...$('contacts').children].map((li) => li.textContent).join('|'); o.chips = $('folderBar').children.length;
    cfg.folderSel = ''; renderContacts(); o.all = $('contacts').children.length;
    // отложенные
    cfg.sched = [{ id: B, text: 'по расписанию', at: Date.now() - 5 }, { id: B, text: 'позже', at: Date.now() + 99999 }]; runSched();
    o.sched = contacts[B].log.map((x) => x.text).join('|') + ' / left ' + cfg.sched.length;
    // входящие: смена срока и сообщение со сроком
    await onData(A, { t: 'ttl', v: 86400, oid: 'o1' }); o.rcvTtl = contacts[A].ttl;
    await onData(A, { t: 'ttl', v: 12345, oid: 'o2' }); o.badRcv = contacts[A].ttl;
    await onData(A, { t: 'msg', mid: 'in1', text: 'входящее', ttl: 3600 }); const im = contacts[A].log.find((x) => x.mid === 'in1'); o.inExp = !!im && im.exp > Date.now() && im.ttl === 3600;
    await onData(A, { t: 'msg', mid: 'in2', text: 'без срока' }); o.inNo = !contacts[A].log.find((x) => x.mid === 'in2').exp;
    return o;
  });
  console.log(JSON.stringify(r));
  must(r.exp && r.swept && r.badTtl, 'исчезающие сообщения: срок, удаление по времени');
  must(/Анна/.test(r.folder) && !/Борис/.test(r.folder) && r.chips === 2 && r.all === 2, 'папки фильтруют чаты');
  must(r.rcvTtl === 86400 && r.badRcv === 0 && r.inExp && r.inNo, 'срок приходит от собеседника, мусорные значения отбрасываются');
  must(r.sched === 'по расписанию / left 1', 'отложенная отправка');
  console.log('errors', errs.filter((e) => !/peerjs|ERR_|Failed to load|WebSocket/.test(e)));
  await a.app.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
