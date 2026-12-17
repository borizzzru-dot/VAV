'use strict';
// ---------- оформление «мессенджер нового поколения»: плавающая стеклянная панель, круглые кнопки, экраны «Настройки» и «Профиль» ----------
// Собственный дизайн, свои значки, системный шрифт: повторяется расположение и стиль (скругления, прозрачность, размытие), без чужих знаков и материалов.
document.body.classList.add('ios');
Object.assign(ICONS, {
  moon: 'M20 14.500A8.500 8.500 0 0 1 9.500 4a7.500 7.500 0 1 0 10.500 10.500zM17 4v3M15.500 5.500h3',
  bell: 'M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2h-15zM10 20.500a2 2 0 0 0 4 0',
  globe: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM3 12h18M12 3c2.500 2.500 3.500 5.500 3.500 9S14.500 18.500 12 21c-2.500-2.500-3.500-5.500-3.500-9S9.500 5.500 12 3z',
  data: 'M5 6c0-1.100 3.100-2 7-2s7 .9 7 2-3.100 2-7 2-7-.9-7-2zM5 6v12c0 1.100 3.100 2 7 2s7-.9 7-2V6M5 12c0 1.100 3.100 2 7 2s7-.9 7-2',
  pulse: 'M3 12h4l2.500-6 4 12 2.500-6H21',
  server: 'M5 4h14c1 0 2 1 2 2v3c0 1-1 2-2 2H5c-1 0-2-1-2-2V6c0-1 1-2 2-2zM5 12h14c1 0 2 1 2 2v3c0 1-1 2-2 2H5c-1 0-2-1-2-2v-3c0-1 1-2 2-2zM7.500 7.500h.01M7.500 15.500h.01'
});
// акцент и новый вид подхватываются из палитры; один раз при переходе: тема «как в системе», акцент темы, мягкие обои
const lookBefore = applyLook;
applyLook = function () {
  if (cfg && !cfg.ios1) { cfg.ios1 = true; cfg.theme = 'system'; cfg.accent = 'theme'; cfg.wall = 'gradient'; cfg.radius = 18; save(); }
  lookBefore();
};

// ---------- нижняя панель: Чаты, Контакты, Настройки, Профиль ----------
PAGES.push(['set', 'Настройки', 'settings']);
const setBtn = mk('button', '', `<i>${svgOf('settings')}</i><span>Настройки</span><em hidden></em>`);
setBtn.type = 'button'; setBtn.dataset.tab = 'set'; setBtn.onclick = () => showPage('set');
pages.set = mk('div', 'page'); pages.set.id = 'page-set'; pages.set.hidden = true; nav.before(pages.set);
const tabOf = (k) => nav.querySelector(`[data-tab="${k}"]`);
tabOf('calls').hidden = true;                       // «Звонки» теперь из меню и из контактов
tabOf('contacts').after(setBtn);
const meAva = mk('div', 'ava tabava'); tabOf('me').querySelector('i').replaceChildren(meAva);
const paintMeAva = () => { if (!cfg || typeof myId !== 'string') return; paintAva(meAva, myId, cfg.name, cfg.avatar); meAva.className = 'ava tabava'; };

// ---------- верх: круглые стеклянные кнопки ----------
const gb = (icon, text, fn) => iconButton(icon, text, fn, 'ib gb');
const barLeft = mk('div', 'bar-left'), barRight = mk('div', 'bar-right gl');
const bSearch = gb('search', 'Поиск', () => openSearch());
const bMore = gb('more', 'Меню', (e) => tgMenu(mainMenu()));
const bPlus = gb('plus', 'Новый чат', () => openSheet(true));
const bShare = gb('share', 'Мой код', () => shareCode());
const bBack = gb('back', 'Назад', () => showPage('contacts'));
bShare.classList.remove('ib'); bShare.classList.add('ib', 'gl');
bar.replaceChildren(barLeft, title, barRight);

// ---------- всплывающее меню ----------
let tgOpen = null;
function closeTg() { if (!tgOpen) return; tgOpen.remove(); tgOpen = null; }
function tgMenu(items) {
  closeTg();
  const wrap = mk('div', 'tg-wrap'), shade = mk('div', 'tg-shade'), box = mk('div', 'tg-menu');
  shade.onclick = closeTg;
  for (const it of items) {
    if (it === '-') { box.append(mk('div', 'tg-gap')); continue; }
    const b = mk('button', '', svgOf(it.icon)); b.type = 'button';
    const t = mk('span'), name = mk('b'); name.textContent = it.text; t.append(name);
    if (it.sub) { const s = mk('small'); s.textContent = it.sub; t.append(s); }
    b.append(t); b.onclick = () => { closeTg(); it.run(); };
    box.append(b);
  }
  wrap.append(shade, box); document.body.append(wrap); tgOpen = wrap;
}
const isDark = () => SKINS[skinId()].dark;
function mainMenu() {
  return [
    { icon: 'moon', text: isDark() ? 'Дневной режим' : 'Ночной режим', run: () => look('theme', isDark() ? 'ios' : 'iosnight') }, '-',
    { icon: 'contacts', text: 'Контакты', run: () => showPage('contacts') },
    { icon: 'phone', text: 'Звонки', run: () => showPage('calls') }, '-',
    { icon: 'plus', text: 'Новый чат', run: () => openSheet(true) },
    { icon: 'star', text: 'Избранное', run: openFavorites }, '-',
    { icon: 'server', text: 'Сервер', sub: parseConn(cfg.conn) ? 'Свой' : 'Общий', run: () => settingsTab('net') }
  ];
}
// раздел открывается сразу, а «Назад» возвращает на экран «Настройки», а не в старый список разделов
async function settingsTab(name) { await openMobileSettings(); showTab(name); settings.dataset.direct = '1'; }
new MutationObserver(() => { if (settings.dataset.direct && !settings.classList.contains('inpane')) { delete settings.dataset.direct; if (settings.open) settings.close(); } }).observe(settings, { attributes: true, attributeFilter: ['class'] });
settings.addEventListener('close', () => { delete settings.dataset.direct; });

// ---------- общие части экранов ----------
const tgIcon = (icon, color) => { const d = mk('div', 'tgico', svgOf(icon)); d.style.background = color; return d; };
const tgRow = (icon, color, title, sub, fn) => row(tgIcon(icon, color), title, sub || '', fn);
const nolead = () => document.createTextNode('');
function hero(withCamera) {
  const box = mk('div', 'tg-hero'), wrap = mk('div', 'herava'), a = mk('div', 'ava big');
  paintAva(a, myId, cfg.name, cfg.avatar); a.className = 'ava big';
  wrap.append(a);
  if (withCamera) wrap.append(iconButton('camera', 'Сменить фото', () => $('meAddPhoto').click(), 'camb'));
  const h = mk('h2'), p = mk('p');
  h.textContent = cfg.name || 'Без имени';
  const ns = $('netState');
  p.textContent = withCamera ? 'Код: ' + myId : (ns.classList.contains('on') ? 'в сети' : ns.textContent);
  if (withCamera) p.onclick = () => copyText(myId).then(() => toast('Код скопирован'));
  box.append(wrap, h, p);
  return box;
}
const keepMe = mk('div'); keepMe.hidden = true; keepMe.append(meBlock); pages.me.append(keepMe);   // прежний блок остаётся скрытым: к нему привязаны кнопки и поля

// ---------- вкладки ----------
const paintBefore = paintPage;
paintPage = function () {
  paintBefore(); keepMe.append(meBlock); paintMeAva();
  if (!contacts || !cfg) return;
  if (tab === 'contacts') {
    const ids = Object.keys(contacts).filter((id) => !contacts[id].pending);
    const last = (id) => contacts[id].log.at(-1)?.time || 0;
    ids.sort((a, b) => (isOnline(b) - isOnline(a)) || (last(b) - last(a)) || nameOf(a).localeCompare(nameOf(b), 'ru'));
    const top = card(tgRow('plus', '#3a8ee6', 'Добавить по коду', '', () => openSheet(true)), tgRow('share', '#2fb36a', 'Пригласить друзей', '', shareCode), tgRow('phone', '#e8913a', 'Недавние звонки', '', () => showPage('calls')));
    const list = card(mk('div', 'tg-cap', ids.length ? 'Контакты · ' + ids.length : 'Контакты'));
    for (const id of ids) {
      const r = row(avaOf(id), nameOf(id), isOnline(id) ? 'в сети' : 'не в сети', () => openProfile(id));
      if (isOnline(id)) r.classList.add('on');
      list.append(r);
    }
    pages.contacts.replaceChildren(top, ids.length ? list : empty('contacts', 'Пока нет контактов', 'Добавьте собеседника по его коду.'));
  }
  if (tab === 'set') {
    pages.set.replaceChildren(hero(true),
      card(tgRow('profile', '#3a8ee6', 'Аккаунт и устройства', 'Имя, код, ваши устройства', () => settingsTab('account')),
        tgRow('chats', '#e8913a', 'Настройки чатов', 'Файлы, ввод, внешний вид переписки', () => settingsTab('chat')),
        tgRow('security', '#2fb36a', 'Конфиденциальность', 'Пароль, шифрование, резервная копия', () => settingsTab('security')),
        tgRow('phone', '#e04b5a', 'Звонки', 'Камера, экран, качество связи', () => settingsTab('calls')),
        tgRow('speaker', '#5a6be0', 'Звук', 'Микрофон, динамик, громкость', () => settingsTab('audio')),
        tgRow('palette', '#9a5ae0', 'Оформление и темы', 'Обои, ночной режим, акцент', () => settingsTab('look')),
        tgRow('server', '#2aa7b8', 'Сеть и сервер', parseConn(cfg.conn) ? 'Свой сервер подключён' : 'Свой сервер, STUN и TURN', () => settingsTab('net')),
        tgRow('data', '#6a7be0', 'Данные и система', 'Работа в фоне, батарея, память', () => settingsTab('system')),
        tgRow('pulse', '#8a8f98', 'Диагностика', 'Проверка связи и устройств', () => settingsTab('diag')),
        tgRow('refresh', '#2fb36a', 'Обновление', 'Новая версия VAV', () => settingsTab('update'))),
      card(tgRow('star', '#f0b429', 'Избранное', '', openFavorites), tgRow('archive', '#8a8f98', 'Архив', '', openArchive)),
      Object.assign(mk('p', 'abbr'), { innerHTML: '<b>VAV</b> — Verified Audio-Video' }));
  }
  if (tab === 'me') {
    const act = (icon, text, fn) => { const b = mk('button', '', svgOf(icon) + `<span>${text}</span>`); b.type = 'button'; b.onclick = fn; return b; };
    const actions = mk('div', 'tg-actions');
    actions.append(act('camera', 'Выбрать фото', () => $('meAddPhoto').click()), act('pen', 'Изменить', () => $('meEdit').click()), act('settings', 'Настройки', () => showPage('set')));
    const info = card();
    const copyRow = row(nolead(), myId, 'Код для связи', () => copyText(myId).then(() => toast('Код скопирован')));
    info.append(copyRow);
    for (const [v, t] of [[cfg.bio, 'О себе'], [cfg.city, 'Город'], [cfg.birth, 'День рождения']]) if (v) info.append(row(nolead(), v, t, null));
    pages.me.replaceChildren(hero(false), actions, info,
      card(tgRow('share', '#3a8ee6', 'Отправить мой код', '', shareCode), tgRow('star', '#f0b429', 'Избранное', '', openFavorites), tgRow('archive', '#8a8f98', 'Архив', '', openArchive)), keepMe);
  }
};

const showBefore = showPage;
showPage = function (key) {
  closeTg(); showBefore(key);
  barLeft.replaceChildren(...(key === 'me' || key === 'set' ? [bShare] : key === 'calls' ? [bBack] : []));
  barRight.replaceChildren(...(key === 'contacts' ? [bSearch, bPlus] : key === 'calls' ? [bSearch] : [bSearch, bMore]));
  fab.hidden = !(key === 'chats' || key === 'contacts');
  fab.innerHTML = svgOf(key === 'contacts' ? 'plus' : 'pen');
};
showPage(tab);
paintMeAva();
