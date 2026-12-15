'use strict';
// ---------- движок тем ----------
const ACCENTS = [['theme', 'Как в теме'], ['#ff7a45', 'VAV'], ['#3390ec', 'Синий'], ['#8b5cf6', 'Фиолетовый'], ['#22a06b', 'Зелёный'], ['#e8497a', 'Малиновый'], ['system', 'Как обои телефона']];
const WALLS = [['pattern', 'Узор'], ['gradient', 'Градиент'], ['plain', 'Гладкий']];
for (const [v, t] of THEMES) if (![...$('sTheme').options].some((o) => o.value === v)) $('sTheme').append(new Option(t, v));
function paintBars() {
  const s = SKINS[skinId()], has = (c) => document.body.classList.contains(c);
  const busy = has('incall') && !has('calltalk') && !has('callmini');
  const top = busy || has('shooting') ? '#0b0f14' : s.bar;
  const low = busy || has('shooting') ? '#0b0f14' : s.bar;
  droid.bars(top, low, luminance(top) > 0.6, luminance(low) > 0.6);
}
const baseLook = applyLook;
applyLook = function () {
  if (!cfg.design2) { cfg.design2 = true; if (cfg.accent === '#ff7a45') cfg.accent = 'theme'; save(); }
  baseLook();
  const root = document.documentElement, id = skinId(), s = SKINS[id];
  root.dataset.theme = s.dark ? 'dark' : 'light'; root.dataset.skin = id;
  for (const k of ['bg', 'side', 'card', 'line', 'text', 'mute', 'bar', 'in', 'out', 'link']) root.style.setProperty('--' + k, s[k]);
  const accent = cfg.accent === 'theme' ? s.accent : cfg.accent === 'system' ? droid.systemAccent() || s.accent : cfg.accent;
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--accent-t', luminance(hex(accent)) > 0.62 ? '#1b0d05' : '#fff');
  // свой цвет акцента подмешиваем и в исходящие сообщения
  root.style.setProperty('--out', cfg.accent === 'theme' ? s.out : `color-mix(in srgb, ${accent} ${s.dark ? 36 : 22}%, ${s.side})`);
  root.style.setProperty('--out-t', s.text);
  root.style.setProperty('--radius', cfg.radius + 'px');
  root.dataset.wall = cfg.wall;
  paintBars();
};
window.vavSystemTheme = () => cfg && applyLook();
function look(key, value, at) {
  const change = () => { cfg[key] = value; if (key === 'theme') $('sTheme').value = value; save(); applyLook(); paintLook(); };
  if (key !== 'theme' || !at || !document.startViewTransition) return change();
  // новая тема «растекается» кругом от пальца
  document.documentElement.style.setProperty('--tx', at.clientX + 'px');
  document.documentElement.style.setProperty('--ty', at.clientY + 'px');
  document.startViewTransition(change);
}
function paintLook() {
  for (const b of document.querySelectorAll('#lookBox [data-k]')) b.classList.toggle('sel', String(cfg[b.dataset.k]) === b.dataset.v);
}
{
  const box = mk('div'); box.id = 'lookBox';
  const group = (title, key, list, cls, decorate) => {
    const h = mk('h3'); h.textContent = title;
    const row = mk('div', cls);
    for (const [v, t] of list) { const b = button(t, () => {}); b.onclick = (e) => look(key, v, e); b.dataset.k = key; b.dataset.v = v; decorate?.(b, v); row.append(b); }
    box.append(h, row);
  };
  group('Тема', 'theme', THEMES, 'themes', (b, v) => {
    const s = SKINS[v], name = b.textContent; b.textContent = '';
    const sample = mk('i', v === 'liquid' ? 'sample glass' : 'sample', '<u></u><u></u><s></s>');
    if (s) for (const [k, val] of Object.entries({ '--p-bg': s.bg, '--p-in': s.in, '--p-out': s.out, '--p-bar': s.bar, '--p-accent': s.accent, '--p-line': s.line })) sample.style.setProperty(k, val);
    else sample.classList.add('auto');
    const label = mk('span'); label.textContent = name; b.append(sample, label);
  });
  group('Цвет акцента', 'accent', ACCENTS, 'chips dots', (b, v) => {
    b.title = b.textContent; b.setAttribute('aria-label', b.textContent); b.textContent = '';
    b.style.background = v === 'system' ? 'conic-gradient(#ff7a45,#e8497a,#8b5cf6,#3390ec,#22a06b,#ff7a45)' : v === 'theme' ? 'linear-gradient(135deg,var(--accent) 50%,var(--card) 50%)' : v;
  });
  group('Обои чата', 'wall', WALLS, 'chips');
  box.append(mk('label', '', 'Скругление сообщений<input type="range" min="6" max="22" step="2" id="sRadius">'));
  document.querySelector('[data-pane="look"] h2').after(box);
  $('sRadius').oninput = () => look('radius', Number($('sRadius').value));
}
