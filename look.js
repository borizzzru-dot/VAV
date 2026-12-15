'use strict';
// ---------- темы и стили на компьютере (те же, что в приложении для Android) ----------
Object.assign(DEFAULTS, { accent: 'theme', radius: 16 });
const ACCENTS = [['theme', 'Как в теме'], ['#ff7a45', 'VAV'], ['#3390ec', 'Синий'], ['#8b5cf6', 'Фиолетовый'], ['#22a06b', 'Зелёный'], ['#e8497a', 'Малиновый']];
for (const [v, t] of THEMES) if (![...$('sTheme').options].some((o) => o.value === v)) $('sTheme').append(new Option(t, v));
const baseLook = applyLook;
applyLook = function () {
  baseLook();
  const root = document.documentElement, id = skinId(), s = SKINS[id];
  root.dataset.theme = s.dark ? 'dark' : 'light'; root.dataset.skin = id;
  for (const k of ['bg', 'side', 'card', 'line', 'text', 'mute', 'bar', 'in', 'out', 'link']) root.style.setProperty('--' + k, s[k]);
  const accent = cfg.accent === 'theme' || !cfg.accent ? s.accent : cfg.accent;
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--accent-t', luminance(hex(accent)) > 0.62 ? '#1b0d05' : '#fff');
  root.style.setProperty('--out', cfg.accent === 'theme' || !cfg.accent ? s.out : `color-mix(in srgb, ${accent} ${s.dark ? 36 : 22}%, ${s.side})`);
  root.style.setProperty('--out-t', s.text);
  root.style.setProperty('--radius', (cfg.radius || 16) + 'px');
};
// в старых настройках стояла тема «light»
const skinBefore = skinId;
function look(key, value, at) {
  const change = () => { cfg[key] = value; if (key === 'theme') $('sTheme').value = value; save(); applyLook(); paintLook(); };
  if (key !== 'theme' || !at || !document.startViewTransition) return change();
  document.documentElement.style.setProperty('--tx', at.clientX + 'px');
  document.documentElement.style.setProperty('--ty', at.clientY + 'px');
  document.startViewTransition(change);
}
function paintLook() {
  for (const b of document.querySelectorAll('#lookBox [data-k]')) b.classList.toggle('sel', String(cfg[b.dataset.k] ?? (b.dataset.k === 'accent' ? 'theme' : '')) === b.dataset.v);
}
{
  const mkEl = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
  const box = mkEl('div'); box.id = 'lookBox';
  const group = (title, key, list, cls, decorate) => {
    const h = mkEl('h3'); h.textContent = title;
    const row = mkEl('div', cls);
    for (const [v, t] of list) { const b = button(t, () => {}); b.onclick = (e) => look(key, v, e); b.dataset.k = key; b.dataset.v = v; decorate?.(b, v); row.append(b); }
    box.append(h, row);
  };
  group('Тема', 'theme', THEMES, 'themes', (b, v) => {
    const s = SKINS[v], name = b.textContent; b.textContent = '';
    const sample = mkEl('i', v === 'liquid' ? 'sample glass' : 'sample', '<u></u><u></u><s></s>');
    if (s) for (const [k, val] of Object.entries({ '--p-bg': s.bg, '--p-in': s.in, '--p-out': s.out, '--p-bar': s.bar, '--p-accent': s.accent, '--p-line': s.line })) sample.style.setProperty(k, val);
    else sample.classList.add('auto');
    const label = mkEl('span'); label.textContent = name; b.append(sample, label);
  });
  group('Цвет акцента', 'accent', ACCENTS, 'chips dots', (b, v) => {
    b.title = b.textContent; b.setAttribute('aria-label', b.textContent); b.textContent = '';
    b.style.background = v === 'theme' ? 'linear-gradient(135deg,var(--accent) 50%,var(--card) 50%)' : v;
  });
  const r = mkEl('label', '', 'Скругление сообщений<input type="range" min="6" max="22" step="2" id="sRadius">');
  box.append(r);
  const pane = document.querySelector('[data-pane="look"]');
  pane.querySelector('h2').after(box);
  $('sTheme').closest('label').hidden = true; // выбор темы теперь в карточках
  $('sRadius').oninput = () => look('radius', Number($('sRadius').value));
  const baseTab = showTab;
  showTab = function (name) { baseTab(name); if (name === 'look') { $('sRadius').value = cfg.radius || 16; paintLook(); } };
}
