'use strict';
// ---------- код безопасности ----------
// Соединение шифруется ключами, отпечатки которых стороны обменивают через сервер знакомств. Если бы кто-то подменил их по дороге,
// у вас и собеседника получились бы разные коды. Совпадение кодов (прочитайте друг другу вслух или сравните лично) подтверждает,
// что вы говорите именно друг с другом, а не через посредника.
async function safetyCode(id) {
  const c = openConn(id)?.peerConnection;
  if (!c) return null;
  const all = await c.getStats(), fps = [];
  all.forEach((r) => { if (r.type === 'certificate' && r.fingerprint) fps.push(String(r.fingerprint).toUpperCase()); });
  if (fps.length < 2) return null;
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode([...new Set(fps)].sort().join('|'))));
  let n = 0n; for (const b of d.slice(0, 15)) n = (n << 8n) | BigInt(b);
  const s = n.toString().padStart(36, '0').slice(-30);
  return s.match(/.{5}/g).join(' ');
}
async function showContactSafety(id) {
  if (!isOnline(id)) return toast('Собеседник должен быть в сети');
  const code = await safetyCode(id);
  if (!code) return toast('Код пока недоступен: подождите секунду и повторите');
  const dlg = document.createElement('dialog');
  dlg.innerHTML = '<h2>Код безопасности</h2><p class="hint"></p><p id="sfCode" style="font:600 22px/1.6 monospace;letter-spacing:1px;text-align:center;user-select:all"></p><div class="actions"><button type="button" id="sfCopy" class="ghost">Копировать</button><button type="button" id="sfOk" class="accent">Закрыть</button></div>';
  dlg.querySelector('.hint').textContent = 'Сравните этот код с кодом у ' + nameOf(id) + ' (позвоните или встретьтесь). Если совпал — соединение не подменено. Код меняется при новом соединении только если сменились ключи устройств.';
  dlg.querySelector('#sfCode').textContent = code;
  dlg.querySelector('#sfCopy').onclick = () => copyText(code).then(() => toast('Скопировано'));
  const done = () => { dlg.close(); dlg.remove(); };
  dlg.querySelector('#sfOk').onclick = done; dlg.oncancel = () => dlg.remove();
  document.body.append(dlg); dlg.showModal();
}
const safetyBaseMenu = contactMenu;
contactMenu = function (id, x, y) {
  if (isGroup?.(id)) return safetyBaseMenu(id, x, y);
  const orig = openMenu;
  openMenu = (mx, my, items) => { openMenu = orig; const i = items.findIndex((it) => /Профиль/.test(it.text || '')); items.splice(i < 0 ? 0 : i + 1, 0, { text: '🔒 Код безопасности', run: () => showContactSafety(id) }); return orig(mx, my, items); };
  try { return safetyBaseMenu(id, x, y); } finally { openMenu = orig; }
};
