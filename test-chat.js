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
  const say = async (x, t) => { await x.p.fill('#text', t); await x.p.press('#text', 'Enter'); };
  await say(a, 'первое'); await b.p.waitForSelector('#contacts li'); await b.p.click('#contacts li'); await b.p.click('#btnAccept');
  await say(a, 'второе'); await say(a, 'третье'); await b.p.waitForSelector('.msg:has-text("третье")');
  console.log('даты и группы', await b.p.evaluate(() => [document.querySelector('.day').textContent, [...document.querySelectorAll('.msg')].map((m) => [m.className, m.querySelector('time')?.textContent || ''])]));
  await a.p.waitForSelector('.msg.out:has-text("третье") .st.read, .msg.out:has-text("третье") .st.delivered');
  console.log('статус', await a.p.evaluate(() => [...document.querySelectorAll('.st')].map((s) => s.title)));
  // реакции
  await b.p.click('.msg:has-text("второе")', { button: 'right' }); await b.p.screenshot({ path: '/tmp/att/menu.png' });
  await b.p.click('.react-row button:text("👍")');
  await a.p.waitForSelector('.msg:has-text("второе") .reacts button.by-peer');
  await a.p.click('.msg:has-text("второе") .reacts button');
  await b.p.waitForFunction(() => document.querySelector('.reacts button')?.textContent === '👍 2');
  await b.p.click('.reacts button');
  await a.p.waitForSelector('.msg:has-text("второе") .reacts button.by-me');
  console.log('реакции', await a.p.textContent('.reacts'), await b.p.textContent('.reacts'), await b.p.getAttribute('.reacts button', 'class'));
  step('реакции');
  // кнопка «вниз»
  for (let i = 0; i < 25; i++) await say(a, 'строка ' + i);
  await b.p.waitForSelector('.msg:has-text("строка 24")');
  await b.p.evaluate(() => { messages.scrollTop = 0; }); await sleep(300);
  await say(a, 'пока читали выше'); await say(a, 'и ещё'); await b.p.waitForSelector('.msg:has-text("и ещё")', { state: 'attached' });
  console.log('прокрутка на месте:', await b.p.evaluate(() => messages.scrollTop), 'счётчик:', await b.p.textContent('#toBottomCount'));
  await b.p.screenshot({ path: '/tmp/att/down.png' });
  await b.p.evaluate(() => document.getElementById('toBottom').click()); await sleep(300);
  console.log('внизу:', await b.p.evaluate(() => atBottom()), await b.p.isHidden('#toBottom'));
  step('кнопка «вниз»');
  // отдельное окно чата
  await b.p.fill('#text', 'черновик в окне');
  await b.p.evaluate(() => document.getElementById('btnPop').click()); await sleep(1200);
  const w = b.app.windows()[1]; w.on('pageerror', (e) => errs.push('chat: ' + e.stack));
  console.log('окно:', await w.title(), await w.inputValue('#text'), await w.locator('.msg').count() > 20, 'в главном:', await b.p.isVisible('#chatAway'));
  await say(a, 'пишу в окно'); await w.waitForSelector('.msg:has-text("пишу в окно")');
  await w.fill('#text', 'ответ из окна'); await w.press('#text', 'Enter'); await a.p.waitForSelector('.msg:has-text("ответ из окна")');
  console.log('фокус остаётся в поле:', await w.evaluate(() => document.activeElement.id));
  await w.click('.msg:has-text("пишу в окно")', { button: 'right' }); await w.click('.react-row button:text("🔥")');
  await a.p.waitForSelector('.msg:has-text("пишу в окно") .reacts');
  await w.click('.msg:has-text("пишу в окно")', { button: 'right' }); await w.click('.menu button:has-text("Ответить")');
  await w.fill('#text', 'с цитатой'); await w.press('#text', 'Enter'); await a.p.waitForSelector('.msg:has-text("с цитатой") .quote');
  await w.click('.msg:has-text("с цитатой")', { button: 'right' }); await w.click('.menu button:has-text("Удалить у всех")'); await w.click('#askYes');
  await a.p.waitForSelector('.msg:has-text("с цитатой")', { state: 'detached' });
  await w.setInputFiles('#file', '/tmp/att/second.png'); await a.p.waitForSelector('.msg [alt="second.png"]');
  await w.click('.msg [alt="second.png"]'); await w.waitForSelector('#vBody img.zoom'); await w.screenshot({ path: '/tmp/att/popview.png' });
  await w.keyboard.press('Escape'); await w.waitForSelector('#viewer', { state: 'hidden' });
  await w.screenshot({ path: '/tmp/att/pop.png' });
  step('в окне работают отправка, реакции, ответ, удаление, файл, просмотр');
  // счётчик новых, пока окно чата не активно
  await b.p.bringToFront(); await b.p.evaluate(() => window.focus()); await sleep(300);
  await w.evaluate(() => { document.hasFocus = () => false; });
  await say(a, 'новое1'); await say(a, 'новое2'); await w.waitForSelector('.msg:has-text("новое2")');
  console.log('в главном окне:', await b.p.textContent('#awayCount'));
  await w.fill('#text', 'не потеряется');
  await b.p.click('#awayBack'); await sleep(600);
  console.log('вернулся:', await b.p.inputValue('#text'), await b.p.isVisible('#messages'), b.app.windows().length);
  await b.p.click('.msg:has-text("новое2")', { button: 'right' }); await b.p.click('.react-row button:text("🔥")');
  // закрытие крестиком окна
  await b.p.evaluate(() => document.getElementById('btnPop').click()); await sleep(1000);
  await b.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x.getTitle() === 'VAV — чат').close()); await sleep(1200);
  console.log('после крестика:', await b.p.isVisible('#messages'), await b.p.inputValue('#text'), await b.p.evaluate(() => ['messages', 'toast', 'viewer', 'ask'].map((i) => i + ':' + (document.getElementById(i)?.ownerDocument === document))));
  step('счётчик, возврат чата');
  // чат в окне во время звонка
  await b.p.evaluate(() => document.getElementById('btnPop').click()); await sleep(800);
  await a.p.click('#btnVideo'); await b.p.click('#ringYes'); await b.p.waitForSelector('#call'); await sleep(2000); await a.p.click('#cChat');
  const w2 = b.app.windows().find((x) => x.url() === 'about:blank'); await w2.evaluate(() => { document.hasFocus = () => false; });
  await say(a, 'во время звонка'); await sleep(800);
  console.log('значок на кнопке чата:', await b.p.textContent('#cChatCount'), await b.p.isVisible('#cChatCount'), await b.p.isVisible('#chatAway'));
  await b.p.screenshot({ path: '/tmp/att/callpop.png' });
  await b.p.click('#cEnd'); await a.p.waitForSelector('#call', { state: 'hidden' });
  step('звонок с чатом в окне');
  // не отправлено и повтор
  await b.p.click('#awayBack');
  await b.app.close(); await sleep(1500);
  await a.p.evaluate(() => Object.values(conns).flat().forEach((c) => c.close())); await sleep(1500);
  await say(a, 'в пустоту'); await a.p.waitForSelector('.msg:has-text("в пустоту") .failed');
  await a.p.screenshot({ path: '/tmp/att/fail.png' });
  await a.p.click('.msg:has-text("в пустоту") .failed button'); await sleep(1000);
  console.log('повтор без собеседника:', await a.p.textContent('#toast'));
  b = await launch('Boris', false);
  await a.p.waitForSelector('.msg:has-text("в пустоту") .st', { timeout: 30000 });
  await b.p.click('#contacts li'); await b.p.waitForSelector('.msg:has-text("в пустоту")');
  console.log('реакция пережила перезапуск:', await b.p.locator('.reacts').count() > 0);
  step('не отправлено и повтор');
  console.log('ошибки:', errs);
  await a.app.close(); await b.app.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
