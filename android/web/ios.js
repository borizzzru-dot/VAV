'use strict';
// ---------- оформление в духе мессенджеров для iPhone: порядок вкладок, шапка по центру, поиск ----------
// Собственный дизайн и собственные значки; шрифт системный.
document.body.classList.add('ios');
// один раз при переходе: тема «как в системе» (дневная/ночная в духе iPhone), синий акцент, мягкие обои
const lookBefore = applyLook;
applyLook = function () {
  if (cfg && !cfg.ios1) { cfg.ios1 = true; cfg.theme = 'system'; cfg.accent = 'theme'; cfg.wall = 'gradient'; cfg.radius = 18; save(); }
  lookBefore();
};
// вкладки: Контакты, Звонки, Чаты, Настройки
PAGES[3][1] = 'Настройки';
nav.querySelector('[data-tab="me"] span').textContent = 'Настройки';
for (const key of ['contacts', 'calls', 'chats', 'me']) nav.append(nav.querySelector(`[data-tab="${key}"]`));
// шапка: пустое место слева, название по центру, «новый чат» справа; поиск — полем под шапкой
const compose = iconButton('pen', 'Новый чат', () => openSheet(true), 'ib compose');
bar.replaceChildren(mk('span', 'bar-gap'), title, compose);
const find = mk('button', 'findbox', `${svgOf('search')}<span>Поиск</span>`); find.type = 'button'; find.onclick = () => openSearch();
bar.after(find);
const showBefore = showPage;
showPage = function (key) { showBefore(key); find.hidden = key !== 'chats'; compose.hidden = key === 'me' || key === 'calls'; };
showPage(tab);
