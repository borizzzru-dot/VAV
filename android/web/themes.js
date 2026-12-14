'use strict';
// ---------- движок тем ----------
// фон, поверхность, карточки, линии, текст, вторичный текст, шапка, чужой пузырь, свой пузырь, акцент, ссылки
const palette = (name, dark, c) => { const [bg, side, card, line, text, mute, bar, inn, out, accent, link] = c.split(' '); return { name, dark, bg, side, card, line, text, mute, bar, in: inn, out, accent, link }; };
const SKINS = {
  pure: palette('Pure White', false, '#f6f7f9 #ffffff #eef1f5 #e5e9ef #12161c #5f6976 #ffffff #ffffff #dbe7ff #2f5fe0 #2455c9'),
  milk: palette('Milk White', false, '#f5f2ea #fdfbf6 #eeeadf #e4ded0 #201c16 #6c6558 #fdfbf6 #fffdf8 #ffe1cd #b34a1b #9c4117'),
  pearl: palette('Pearl White', false, '#f0eff5 #fbfaff #e9e7f1 #dcd9e8 #1b1a22 #656275 #fbfaff #ffffff #e3ddfa #6450bd #5541a8'),
  cream: palette('Warm Cream', false, '#f7f0e0 #fffaf0 #f1e8d3 #e7dbc0 #2a2113 #71644a #fffaf0 #fffdf7 #fbe5b0 #8c5d08 #7d5206'),
  beige: palette('Soft Beige', false, '#eee6dd #f8f2eb #e7ddd1 #dbcebd #2a221b #6b5e54 #f8f2eb #fcf8f3 #e8d2bd #85563a #774c31'),
  ice: palette('Ice Blue', false, '#e9f2f9 #f8fcff #e0edf7 #cfe1ee #0f2230 #4f697b #f8fcff #ffffff #cbe7fb #12679a #0f5b89'),
  mint: palette('Mint Breeze', false, '#e9f5f0 #f8fdfb #deefe8 #cbe4da #10241d #49685c #f8fdfb #ffffff #c6eedb #0e7054 #0b624a'),
  lavender: palette('Lavender Light', false, '#f1edfb #fcfaff #eae4f8 #dcd3f0 #211b33 #645b7f #fcfaff #ffffff #e4d8fc #7043c0 #6139ac'),
  sand: palette('Sand Light', false, '#f1e9da #fbf5e9 #eadfca #ded0b5 #2b2314 #6c5f44 #fbf5e9 #fefaf1 #edd8a8 #7d5712 #714e10'),
  arctic: palette('Arctic Minimal', false, '#ffffff #ffffff #f3f5f7 #e9ecef #0b0d10 #5f666e #ffffff #f1f3f5 #e0e6ec #1c2530 #0b5fad'),
  liquid: palette('Liquid Glass', false, '#eef1f8 #f7f8fd #eceefa #dfe3f4 #161b2b #4c566f #f8f9fe #ffffff #dce2ff #5257c4 #454aae'),
  geek: palette('Geek Dark', true, '#0b0c10 #111318 #161a20 #272c36 #eaeaea #9aa0ab #111318 #161a20 #2b1519 #d43737 #ff5c5c'),
  dark: palette('Ночная', true, '#0f1720 #17212b #222e3b #2b3947 #f2f5f8 #8595a6 #17212b #1f2b38 #47352f #ff7a45 #ff9a70'),
  graphite: palette('Графит', true, '#141519 #1c1e23 #282b32 #33363f #f2f3f5 #9598a2 #1c1e23 #262930 #443530 #ff8a5c #ffa882'),
  amoled: palette('Чёрная (AMOLED)', true, '#000000 #000000 #15171b #22252b #f2f3f5 #8b8f98 #000000 #15171b #352118 #ff7a45 #ff9a70')
};
const skinId = () => {
  if (cfg.theme === 'light') return 'pure';
  if (SKINS[cfg.theme]) return cfg.theme;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'milk';
};
const THEMES = [['system', 'Как в системе'], ...Object.entries(SKINS).map(([id, s]) => [id, s.name])];
const ACCENTS = [['theme', 'Как в теме'], ['#ff7a45', 'VAV'], ['#3390ec', 'Синий'], ['#8b5cf6', 'Фиолетовый'], ['#22a06b', 'Зелёный'], ['#e8497a', 'Малиновый'], ['system', 'Как обои телефона']];
const WALLS = [['pattern', 'Узор'], ['gradient', 'Градиент'], ['plain', 'Гладкий']];
for (const [v, t] of THEMES) if (![...$('sTheme').options].some((o) => o.value === v)) $('sTheme').append(new Option(t, v));
const hex = (c) => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = c; return x.fillStyle; };
const luminance = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); return 0.299 * r + 0.587 * g + 0.114 * b; };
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
