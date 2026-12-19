// Проверка на эмуляторе Android вместе с программой для компьютера: свой сервер (TLS + TURN), чат, файлы, звонки.
const { _android, _electron } = require('playwright-core');
const { PeerServer } = require('peer');
const { execSync, execFileSync, spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '../..'), OUT = process.env.OUT || '/tmp/out', PKG = 'app.vav.messenger';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 32e6 });
const errs = []; let failed = false;
const step = (s) => console.log('ok:', s);
const check = async (name, fn) => { try { await fn(); step(name); } catch (e) { failed = true; console.log('FAIL:', name, '-', e.message.split('\n')[0]); } };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vav-'));
  execSync(`openssl req -x509 -newkey rsa:2048 -nodes -keyout ${tmp}/k.pem -out ${tmp}/c.pem -days 2 -subj /CN=vav`, { stdio: 'ignore' });
  const fp = 'sha256/' + execSync(`openssl x509 -in ${tmp}/c.pem -outform DER | openssl dgst -sha256 -binary | base64`, { encoding: 'utf8' }).trim();
  PeerServer({ port: 9443, host: '0.0.0.0', path: '/', key: 'testkey', ssl: { key: fs.readFileSync(tmp + '/k.pem'), cert: fs.readFileSync(tmp + '/c.pem') } });
  const ip = Object.values(os.networkInterfaces()).flat().find((i) => i.family === 'IPv4' && !i.internal).address;
  const turn = spawn('turnserver', ['-n', '--lt-cred-mech', '-u', 'u:passw0rd', '-r', 'vav', '--listening-port', '3478', '--relay-ip', ip, '--no-tls', '--no-dtls', '--no-cli', '--log-file', 'stdout'], { stdio: 'ignore' });
  const conn = (h) => 'VAV1:' + Buffer.from(JSON.stringify({ h, p: 9443, k: 'testkey', f: fp, u: 'u', w: 'passw0rd', t: 3478 })).toString('base64');

  const dir = tmp + '/pc'; fs.mkdirSync(dir);
  fs.writeFileSync(dir + '/prefs.json', JSON.stringify({ tray: false, downloadDir: dir + '/dl' }));
  const app = await _electron.launch({ cwd: ROOT, executablePath: require(path.join(ROOT, 'node_modules/electron')), args: ['.', '--no-sandbox', '--user-data-dir=' + dir, '--use-fake-device-for-media-stream', '--no-proxy-server', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const pc = await app.firstWindow();
  pc.on('pageerror', (e) => errs.push('pc: ' + e.message));
  await pc.waitForFunction(() => typeof cfg !== 'undefined' && cfg);
  await pc.evaluate((c) => { Object.assign(cfg, { name: 'Компьютер', conn: c }); renderMe(); restartPeer(); }, conn(ip));
  await pc.waitForFunction(() => document.getElementById('netState').classList.contains('on'));
  const pcId = await pc.textContent('#myId');
  step('программа на компьютере в сети');

  for (const p of ['CAMERA', 'RECORD_AUDIO', 'POST_NOTIFICATIONS', 'BLUETOOTH_CONNECT']) adb('shell', 'pm', 'grant', PKG, 'android.permission.' + p);
  const [device] = await _android.devices();
  let phone;
  const start = async () => {
    adb('shell', 'am', 'start', '-W', '-n', PKG + '/app.vav.MainActivity');
    const view = await device.webView({ pkg: PKG }, { timeout: 60000 });
    phone = await view.page();
    phone.on('pageerror', (e) => errs.push('phone: ' + e.stack));
    phone.on('response', (r) => { if (r.status() >= 400) console.log('  ответ', r.status(), r.url()); });
    phone.on('console', (m) => { if (m.type() === 'error') errs.push('phone console: ' + m.text().slice(0, 300)); });
    await phone.waitForFunction(() => typeof cfg !== 'undefined' && cfg, null, { timeout: 60000 });
  };
  const shot = async (n) => { try { await device.screenshot({ path: `${OUT}/${n}.png` }); } catch (e) { console.log('снимок', n, e.message); } };
  const phoneDo = (f, a) => phone.evaluate(f, a);
  const until = (f, a, t = 30000) => phone.waitForFunction(f, a, { timeout: t, polling: 300 });
  await start();
  step('приложение запустилось, WebView ' + (await phoneDo(() => navigator.userAgent.match(/Chrome\/[\d.]+/)[0])));
  await shot('01-start');
  await check('экран разрешений при первом запуске объясняет каждое и закрывается', async () => {
    await until(() => document.getElementById('onb')?.open, null, 15000);
    const t = await phoneDo(() => document.getElementById('onb').textContent);
    if (!/Микрофон/.test(t) || !/Камера/.test(t) || !/Уведомления/.test(t) || !/файл/.test(t)) throw new Error('в окне нет пояснений: ' + t.slice(0, 80));
    await shot('01b-permissions');
    await phoneDo(() => document.getElementById('onbDone').click());
    await until(() => !document.getElementById('onb'), null, 5000);
  });

  await check('свой сервер через туннель с проверкой сертификата', async () => {
    await phoneDo((c) => { Object.assign(cfg, { name: 'Телефон', conn: c }); renderMe(); save(); restartPeer(); }, conn('10.0.2.2'));
    await until(() => $('netState').classList.contains('on'), null, 40000);
  });
  const phoneId = await phoneDo(() => myId);
  await check('чужой сертификат не принимается', async () => {
    await phoneDo((c) => { cfg.conn = c; restartPeer(); }, 'VAV1:' + Buffer.from(JSON.stringify({ h: '10.0.2.2', p: 9443, k: 'testkey', f: 'sha256/AAAA', u: 'u', w: 'passw0rd', t: 3478 })).toString('base64'));
    await sleep(6000);
    if (await phoneDo(() => !!peer?.open)) throw new Error('соединился с неверным отпечатком');
    await phoneDo((c) => { cfg.conn = c; save(); restartPeer(); }, conn('10.0.2.2'));
    await until(() => peer?.open, null, 40000);
  });

  await check('сообщения в обе стороны', async () => {
    await phoneDo((id) => { ensureContact(id).pending = false; save(); select(id); }, pcId);
    await until(() => isOnline(current), null, 60000);
    await phoneDo(() => { $('text').value = 'Привет с Android'; $('sendForm').requestSubmit(); });
    await pc.click('#contacts li'); await pc.click('#btnAccept');
    await pc.waitForSelector('.msg:has-text("Привет с Android")');
    await pc.fill('#text', 'Ответ с компьютера'); await pc.press('#text', 'Enter');
    await until(() => contacts[current].log.some((m) => m.text === 'Ответ с компьютера'));
  });
  await check('имя собеседника получено', async () => {
    await sleep(3000);
    const state = await phoneDo(() => ({ name: contacts[current].name, conns: (conns[current] || []).map((c) => [c.open, c.pinged]), log: logs.slice(-12) }));
    if (state.name !== 'Компьютер') throw new Error(JSON.stringify(state) + ' | пк: ' + JSON.stringify(await pc.evaluate(() => ({ me: cfg.name, log: logs.slice(-12), conns: Object.values(conns).map((l) => l.map((c) => [c.open, c.pinged])) }))));
  });
  await check('файл с компьютера сохраняется на телефоне без искажений', async () => {
    const data = Buffer.alloc(2e6); for (let i = 0; i < data.length; i++) data[i] = (i * 31) % 251;
    await pc.setInputFiles('#file', { name: 'отчёт.bin', mimeType: 'application/octet-stream', buffer: data });
    await until(() => contacts[current].log.some((m) => m.fname === 'отчёт.bin' && m.path && !m.xfer), null, 60000);
    const sum = await phoneDo(async () => { const b = await native.fileRead(contacts[current].log.find((m) => m.fname === 'отчёт.bin').path); return [b.length, b.reduce((a, x) => (a + x) >>> 0, 0)]; });
    if (sum[0] !== data.length || sum[1] !== data.reduce((a, x) => (a + x) >>> 0, 0)) throw new Error('не совпадает ' + sum);
  });
  await check('PDF открывается внутри приложения', async () => {
    const pdfText = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF';
    await pc.setInputFiles('#file', { name: 'схема.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdfText) });
    await until(() => contacts[current].log.some((m) => m.fname === 'схема.pdf' && m.path && !m.xfer), null, 40000);
    await phoneDo(() => openViewer(current, contacts[current].log.find((m) => m.fname === 'схема.pdf')));
    await until(() => [...document.querySelectorAll('.pdf img')].some((i) => i.naturalWidth > 0), null, 20000);
    await sleep(800); await shot('02-pdf');
    await phoneDo(() => $('viewer').close());
  });
  await check('файл с телефона доходит на компьютер', async () => {
    await phoneDo(() => offerFile(current, new File([new Uint8Array(1.2e6).fill(9)], 'с телефона.bin')));
    for (let i = 0; i < 100; i++) { const f = dir + '/dl/с телефона.bin'; if (fs.existsSync(f) && fs.statSync(f).size === 1200000) return; await sleep(300); }
    throw new Error('не дошёл');
  });
  await sleep(500); await shot('03-chat');

  adb('shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed'); // подсказку о полном экране человек закрывает один раз
  await check('видеозвонок: картинка в обе стороны', async () => {
    await phoneDo(() => $('btnVideo').click());
    await pc.waitForSelector('#ring[open]'); await pc.click('#ringYes');
    await until(() => call?.pc?.connectionState === 'connected', null, 45000);
    await until(() => $('rCam').videoWidth > 0 && $('myCam').videoWidth > 0, null, 30000);
    await pc.waitForFunction(() => rCam.videoWidth > 0, null, { timeout: 30000 });
    await sleep(2000); await shot('04-video');
  });
  await check('панель тапом, во весь экран, перенос своей камеры, поворот', async () => {
    const tap = async () => {
      const [w, h] = await phoneDo(() => [innerWidth, innerHeight]).then(async () => {
        const m = /(\d+)x(\d+)\s*$/.exec(adb('shell', 'wm', 'size').trim()), land = await phoneDo(() => innerWidth > innerHeight);
        const a = Number(m[1]), b = Number(m[2]); return land ? [Math.max(a, b), Math.min(a, b)] : [Math.min(a, b), Math.max(a, b)];
      });
      adb('shell', 'input', 'tap', String(Math.round(w / 2)), String(Math.round(h * 0.62))); await sleep(1800); // касание — мимо своего окошка: по нему тап меняет окна местами
    };
    const hidden = () => phoneDo(() => document.body.classList.contains('barhidden'));
    try {
      adb('shell', 'settings', 'put', 'system', 'accelerometer_rotation', '0');
      adb('shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed'); // системную подсказку о полном экране человек закрывает один раз
      for (const [turnTo, name] of [[0, 'portrait'], [1, 'landscape']]) {
        adb('shell', 'settings', 'put', 'system', 'user_rotation', String(turnTo)); await sleep(3000);
        const before = await phoneDo(() => innerHeight);
        await tap();
        for (let i = 0; i < 6 && !(await hidden()); i++) { await sleep(2500); if (!(await hidden())) await tap(); } // эмулятор бывает занят: касание может потеряться или обработаться с опозданием
        if (!(await hidden())) throw new Error(name + ': тап не спрятал панель');
        const s = await phoneDo(() => ({ h: innerHeight, w: innerWidth, dpr: devicePixelRatio, peer: $('rCamBox').getBoundingClientRect().toJSON(), me: $('myCamBox').getBoundingClientRect().toJSON() }));
        if (s.h < before) throw new Error(name + ': экран стал меньше ' + [before, s.h]);
        if (Math.abs(s.peer.width - s.w) > 2 || Math.abs(s.peer.height - s.h) > 2) throw new Error(name + ': собеседник не во весь экран ' + JSON.stringify(s));
        const px = (v) => String(Math.round(v * s.dpr));
        adb('shell', 'input', 'swipe', px(s.me.x + s.me.width / 2), px(s.me.y + s.me.height / 2), px(s.w * (turnTo ? 0.75 : 0.3)), px(s.h * (turnTo ? 0.7 : 0.35)), '900'); await sleep(1200);
        const me = await phoneDo(() => $('myCamBox').getBoundingClientRect().toJSON());
        if (Math.abs(me.x - s.me.x) < 40 && Math.abs(me.y - s.me.y) < 40) throw new Error(name + ': камера не переместилась ' + JSON.stringify([s.me, me]));
        if (!(await hidden())) throw new Error(name + ': перенос переключил панель');
        await shot('04-full-' + name);
        await tap();
        for (let i = 0; i < 6 && (await hidden()); i++) { await sleep(2500); if (await hidden()) await tap(); }
        if (await hidden()) throw new Error(name + ': панель не вернулась');
      }
      await tap(); adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await sleep(1500);
      if (await hidden() || await phoneDo(() => !call || document.body.classList.contains('callmini'))) throw new Error('«Назад» не вернул панель');
    } finally {
      adb('shell', 'settings', 'put', 'system', 'user_rotation', '0'); await sleep(2500);
    }
  });
  await check('смена камеры во время звонка', async () => {
    await phoneDo(() => flipCam());
    await until(() => call.cam?.readyState === 'live' && !call.busy, null, 20000);
  });
  await check('картинка в картинке при сворачивании', async () => {
    adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
    await sleep(2500); await shot('05-pip');
    if (!/pinned/i.test(adb('shell', 'dumpsys', 'activity', 'activities'))) throw new Error('режим не включился');
    adb('shell', 'am', 'start', '-n', PKG + '/app.vav.MainActivity'); await sleep(1500);
  });
  await check('завершение звонка', async () => {
    await phoneDo(() => $('cEnd').click());
    await pc.waitForSelector('#call', { state: 'hidden' });
  });

  adb('shell', 'input', 'keyevent', 'KEYCODE_HOME'); await sleep(8000);
  await check('сообщение в фоне: уведомление', async () => {
    await pc.fill('#text', 'Фоновое сообщение'); await pc.press('#text', 'Enter');
    for (let i = 0; i < 40; i++) { if (adb('shell', 'dumpsys', 'notification', '--noredact').includes('Новое сообщение')) return; await sleep(500); }
    throw new Error('нет уведомления');
  });
  await check('входящий звонок в фоне и ответ из уведомления', async () => {
    await sleep(12000); // всплывшее уведомление о сообщении должно уйти
    await pc.click('#btnAudio');
    await until(() => !!ringing, null, 30000);
    await sleep(1500); await shot('06-ring');
    if (!adb('shell', 'dumpsys', 'notification', '--noredact').includes('Аудиозвонок')) throw new Error('нет уведомления о звонке');
    adb('shell', 'am', 'start', '-a', 'app.vav.answer', '-n', PKG + '/app.vav.MainActivity');
    await until(() => call?.pc?.connectionState === 'connected', null, 45000);
    await sleep(2000); await shot('07-voice');
    await pc.click('#cEnd'); await until(() => !call);
  });

  await check('звонок при выключенном экране: окно поверх блокировки, переписка закрыта', async () => {
    adb('shell', 'am', 'start', '-n', PKG + '/app.vav.MainActivity'); await sleep(1500);
    adb('shell', 'locksettings', 'set-pin', '1111');
    try {
    adb('shell', 'input', 'keyevent', 'KEYCODE_SLEEP'); await sleep(20000);
    await pc.click('#btnAudio');
    await until(() => !!ringing, null, 30000);
    await sleep(3000); await shot('08-locked-ring');
    if (!(await phoneDo(() => document.body.classList.contains('overlock')))) throw new Error('нет защиты поверх блокировки');
    await phoneDo(() => answer(false));
    await until(() => call?.pc?.connectionState === 'connected', null, 45000);
    await sleep(2500); await shot('09-locked-call');
    const front = adb('shell', 'dumpsys', 'activity', 'activities').split('\n').filter((l) => /ResumedActivity/.test(l)).join(' ');
    if (!front.includes(PKG)) throw new Error('экран звонка спрятался за блокировку: ' + front.trim());
    if (await phoneDo(() => getComputedStyle($('cMore')).display !== 'none' || getComputedStyle(document.querySelector('aside')).display !== 'none')) throw new Error('переписка доступна');
    await pc.click('#cEnd'); await until(() => !call);
    } finally {
      adb('shell', 'locksettings', 'clear', '--old', '1111');
      adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'); await sleep(1000);
      adb('shell', 'wm', 'dismiss-keyguard'); await sleep(1500);
      adb('shell', 'am', 'start', '-n', PKG + '/app.vav.MainActivity'); await sleep(2500);
    }
    if (await phoneDo(() => document.body.classList.contains('overlock'))) throw new Error('защита не снялась');
  });
  await check('кнопка «Назад» из чата возвращает к списку', async () => {
    await phoneDo(() => select(Object.keys(contacts)[0])); await sleep(800);
    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await sleep(1500);
    if (await phoneDo(() => document.body.classList.contains('inchat') || !!current)) throw new Error('чат не закрылся');
  });
  await check('проверка обновлений отвечает без ошибки', async () => {
    const r = await phoneDo(() => native.updateCheck());
    if (r.error) throw new Error(r.error);
  });
  await check('данные сохраняются после перезапуска (ключ Android Keystore)', async () => {
    await sleep(1500);
    adb('shell', 'am', 'force-stop', PKG); await sleep(1500);
    await start();
    const got = await phoneDo(() => [myId, Object.keys(contacts).length, cfg.name]);
    if (got[0] !== phoneId || got[1] !== 1 || got[2] !== 'Телефон') throw new Error(JSON.stringify(got));
  });
  await check('темы', async () => {
    await phoneDo(() => { cfg.theme = 'light'; cfg.accent = '#3390ec'; applyLook(); renderContacts(); });
    await sleep(800); await shot('10-light');
    await phoneDo(() => select(Object.keys(contacts)[0]));
    await sleep(3000); await shot('11-chat-light');
    const top = await phoneDo(() => !!document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('#chat'));
    if (!top) throw new Error('чат не на экране: ' + JSON.stringify(await phoneDo(() => [document.body.className, $('chat').hidden, $('chat').offsetHeight, innerHeight])));
  });

  await check('новые темы, навигация, профиль и поиск', async () => {
    for (const t of ['liquid', 'geek']) {
      await phoneDo(`(() => { closeScreens(); if (current) closeChat(); cfg.theme = '${t}'; cfg.accent = 'theme'; applyLook(); showPage('chats'); renderContacts(); })()`);
      await sleep(1200); await shot('12-list-' + t);
      await phoneDo(() => select(Object.keys(contacts)[0])); await sleep(3000); await shot('13-chat-' + t);
      // неподвижный экран не должен перерисовываться без конца
      const busy = await phoneDo(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getTiming().iterations === Infinity).map((a) => a.animationName));
      if (busy.length) throw new Error(t + ': бесконечные анимации ' + busy);
      const fps = await phoneDo(() => new Promise((res) => { let n = 0; const from = performance.now(); const tick = () => { n++; performance.now() - from < 2000 ? requestAnimationFrame(tick) : res(Math.round(n / 2)); }; requestAnimationFrame(tick); }));
      step(`тема ${t}: ${fps} кадров в секунду на эмуляторе`);
    }
    await phoneDo(() => openProfile(current)); await sleep(1200); await shot('14-profile');
    if (!(await phoneDo(() => document.querySelector('.scr-profile .hero-card')?.offsetWidth > innerWidth * 0.8))) throw new Error('профиль не на всю ширину');
    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await sleep(1000);
    if (await phoneDo(() => !!document.querySelector('.scr-profile:not(.leaving)') || !current)) throw new Error('«Назад» не закрыл профиль');
    await phoneDo(() => { closeChat(); showPage('me'); }); await sleep(1000); await shot('15-me');
    await phoneDo(() => showPage('calls')); await sleep(800); await shot('16-calls');
    if (!(await phoneDo(() => document.querySelectorAll('#page-calls .row-item').length))) throw new Error('нет истории звонков');
    await phoneDo(() => { showPage('chats'); openSearch(); const i = $('findAll'); i.value = 'a'; i.dispatchEvent(new Event('input')); }); await sleep(800); await shot('17-search');
    await phoneDo(() => closeScreens());
  });
  await check('камера в приложении', async () => {
    await phoneDo(() => { select(Object.keys(contacts)[0]); openCamera(); });
    await sleep(5000); await shot('18-camera');
    if (!(await phoneDo(() => document.querySelector('.shoot video')?.videoWidth > 0))) throw new Error('нет картинки');
    await phoneDo(() => closeScreens());
  });

  await check('очистка кэша не трогает переписку и файлы', async () => {
    const before = await phoneDo(() => [Object.keys(contacts).length, Object.values(contacts)[0].log.length]);
    const r = await phoneDo(() => native.cacheClear());
    if (!(r && r.size >= 0 && r.freed >= 0)) throw new Error(JSON.stringify(r));
    const after = await phoneDo(async () => [Object.keys(contacts).length, Object.values(contacts)[0].log.length, (await native.fileRead(Object.values(contacts)[0].log.find((m) => m.fname === 'отчёт.bin').path))?.length]);
    if (after[0] !== before[0] || after[1] !== before[1] || after[2] !== 2e6) throw new Error(JSON.stringify([before, after]));
    step('кэш после очистки: ' + r.size + ' байт, освобождено ' + r.freed);
  });

  await check('меню скрепки без голосового, у аккаунта есть ключи', async () => {
    await phoneDo(() => { select(Object.keys(contacts)[0]); $('btnFile').click(); }); await sleep(800); await shot('19-attach');
    const names = await phoneDo(() => [...document.querySelectorAll('.attach button small')].map((x) => x.textContent));
    if (names.length !== 6 || names.includes('Голосовое')) throw new Error(JSON.stringify(names));
    await phoneDo(() => closeMenu());
    const acc = await phoneDo(() => !!cfg.acc?.pub && cfg.devs.some((d) => d.id === myId && d.kind === 'phone'));
    if (!acc) throw new Error('нет аккаунта');
    await phoneDo(() => { openProfileEdit(); }); await sleep(800); await shot('20-profile-edit');
    await phoneDo(() => { $('peBio').value = 'проверка'; $('peYes').click(); });
    if ((await phoneDo(() => cfg.bio)) !== 'проверка') throw new Error('«Изменить» не сохранил');
  });

  await check('дополнительное шифрование: выключено по умолчанию, включается в настройках', async () => {
    const r = await phoneDo(async () => {
      const off = cfg.xenc === false && !!document.getElementById('sXenc');
      openSettings(); await new Promise((x) => setTimeout(x, 400)); showTab('security');
      const box = document.getElementById('sXenc'); box.checked = true; await saveSettings();
      const on = cfg.xenc === true;
      cfg.xenc = false; xApply();
      const key = await xSafety('A'.repeat(43) + '.' + 'B'.repeat(43));
      return { off, on, key: /^(\d{5} ){5}\d{5}$/.test(key), seal: typeof xSeal === 'function' };
    });
    if (!r.off || !r.on || !r.key || !r.seal) throw new Error(JSON.stringify(r));
  });

  await check('ретранслятор Metered: поле есть, ссылка и ключ разбираются', async () => {
    const r = await phoneDo(() => ({ field: !!document.getElementById('sMetered'), a: meteredUrl('myapp:AbCdEfGh12345678'), b: meteredUrl('https://x.metered.live/api/v1/turn/credentials?apiKey=ABCDEFGHIJKL1234'), bad: meteredUrl('https://evil.example/credentials?apiKey=ABCDEFGHIJKL1234'), ok: meteredOk([{ urls: 'stun:a:1' }, { urls: ['turn:a:2'], username: 'u', credential: 'p' }]) }));
    if (!r.field || r.a !== 'https://myapp.metered.live/api/v1/turn/credentials?apiKey=AbCdEfGh12345678' || !r.b || r.bad || !r.ok) throw new Error(JSON.stringify(r));
  });

  await check('оформление в духе iPhone: порядок вкладок, поиск, тема', async () => {
    const r = await phoneDo(() => ({ ios: document.body.classList.contains('ios'), tabs: [...document.querySelectorAll('.tabs button')].map((b) => b.dataset.tab).join(','), glass: !!document.querySelector('.bar-right.gl'), skins: !!SKINS.ios && !!SKINS.iosnight }));
    if (!r.ios || r.tabs !== 'chats,contacts,set,calls,me' && r.tabs !== 'chats,calls,contacts,set,me' || !r.glass || !r.skins) throw new Error(JSON.stringify(r));
    await phoneDo(() => { cfg.theme = 'iosnight'; applyLook(); showPage('chats'); }); await sleep(500); await shot('21-ios-night');
    await phoneDo(() => { cfg.theme = 'ios'; applyLook(); }); await sleep(400); await shot('22-ios-day');
  });

  await check('голосовая комната на телефоне: создание, приглашение, вход и выход видны на компьютере', async () => {
    const pcKey = await phoneDo(() => Object.keys(contacts).find((k) => !contacts[k].group));
    await pc.evaluate((id) => { if (contacts[id]) contacts[id].pending = false; }, phoneId);
    await phoneDo((pcId) => { openRooms(); const room = { id: 'rt' + Date.now(), name: 'Тестовая', members: [pcId] }; (cfg.rooms ||= []).push(room); R.cur = room.id; save(); rsend(pcId, { t: 'rinv', rid: room.id, name: room.name, mem: [myId, pcId] }); paint(); }, pcKey);
    await pc.waitForFunction(() => (cfg.rooms || []).some((r) => r.name === 'Тестовая'), null, { timeout: 20000 });
    if (!(await phoneDo(() => document.getElementById('roomsDlg').open && /Тестовая/.test(document.getElementById('roomsDlg').textContent)))) throw new Error('окно комнаты не открылось');
    await shot('23-room');
    await phoneDo(() => roomJoin());
    await until(() => R.in && R.present[R.in]?.has(myId), null, 15000);
    await pc.waitForFunction((id) => Object.values(R.present).some((s) => s.has(id)), phoneId, { timeout: 20000 });
    await phoneDo(() => roomLeave());
    await pc.waitForFunction((id) => !Object.values(R.present).some((s) => s.has(id)), phoneId, { timeout: 20000 });
    await phoneDo(() => document.getElementById('roomsDlg').close());
  });

  console.log('ошибки страницы:', JSON.stringify(errs, null, 1));
  fs.writeFileSync(OUT + '/logcat.txt', adb('logcat', '-d', '-t', '1500', '*:W'));
  await app.close(); turn.kill();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL:', e.stack); try { fs.writeFileSync(OUT + '/logcat.txt', adb('logcat', '-d', '-t', '2000', '*:W')); } catch {} process.exit(1); });
