'use strict';
// ---------- цвета тем: общие для компьютера и телефона ----------
// фон, поверхность, карточки, линии, текст, вторичный текст, шапка, чужой пузырь, свой пузырь, акцент, ссылки
const palette = (name, dark, c) => { const [bg, side, card, line, text, mute, bar, inn, out, accent, link] = c.split(' '); return { name, dark, bg, side, card, line, text, mute, bar, in: inn, out, accent, link }; };
const SKINS = {
  ios: palette('Дневная (iPhone)', false, '#ffffff #ffffff #f2f2f7 #d1d1d6 #000000 #8e8e93 #f9f9f9 #ffffff #3a8ee6 #3a8ee6 #3a8ee6'),
  iosnight: palette('Ночная (iPhone)', true, '#000000 #000000 #1c1c1e #38383a #ffffff #8e8e93 #1c1c1e #262628 #4ea1f2 #4ea1f2 #6fb6ff'),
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
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  if (typeof droid !== 'undefined') return dark ? 'iosnight' : 'ios'; // на телефоне по умолчанию оформление в духе iPhone
  return dark ? 'dark' : 'milk';
};
const THEMES = [['system', 'Как в системе'], ...Object.entries(SKINS).map(([id, s]) => [id, s.name])];
const hex = (c) => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = c; return x.fillStyle; };
const luminance = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); return 0.299 * r + 0.587 * g + 0.114 * b; };
