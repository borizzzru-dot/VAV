// Собирает веб-часть Android: общее ядро из корня репозитория + мобильный слой из android/web
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const out = process.argv[2] || path.join(__dirname, 'app/src/main/assets/web');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of ['style.css', 'app.js', 'media.js', 'chat.js', 'ui.js', 'call.js', 'stage.js', 'settings.js', 'account.js', 'xcrypt.js', 'skins.js', 'groups.js', 'safety.js']) fs.copyFileSync(path.join(root, f), path.join(out, f));
for (const f of fs.readdirSync(path.join(__dirname, 'web'))) fs.copyFileSync(path.join(__dirname, 'web', f), path.join(out, f));
fs.copyFileSync(require.resolve('peerjs/dist/peerjs.min.js', { paths: [root] }), path.join(out, 'peerjs.min.js'));

let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const swap = (from, to) => { if (!html.includes(from)) throw new Error('в index.html не найдено: ' + from); html = html.replace(from, () => to); };
swap('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">');
swap('<link rel="stylesheet" href="style.css">', '<link rel="stylesheet" href="style.css">\n<link rel="stylesheet" href="mobile.css">\n<link rel="stylesheet" href="design.css">\n<link rel="stylesheet" href="ios.css">');
swap('<script src="node_modules/peerjs/dist/peerjs.min.js"></script>', '<script src="bridge.js"></script>\n<script src="peerjs.min.js"></script>');
swap('<h3>Репозиторий</h3><p>https://github.com/borizzzru-dot/VAV</p><div class="inline wrap"><button type="button" id="updRepo" class="ghost">Открыть репозиторий</button><button type="button" id="updReleases" class="ghost">Все версии</button></div>', '');
swap('<script src="account.js"></script>\n<script src="xcrypt.js"></script>\n<script src="skins.js"></script>\n', ''); // эти три подключает блок ниже: дубль даёт «already been declared»
swap('<script src="settings.js"></script>', '<script src="settings.js"></script>\n<script src="account.js"></script>\n<script src="xcrypt.js"></script>\n<script src="skins.js"></script>\n<script src="icons.js"></script>\n<script src="themes.js"></script>\n<script src="mobile.js"></script>\n<script src="screens.js"></script>\n<script src="ios.js"></script>\n<script src="roomsm.js"></script>');
// стили и движок тем компьютера не нужны: у телефона свои (themes.js, design.css)
html = html.replace('<link rel="stylesheet" href="look.css">\n', '').replace('<link rel="stylesheet" href="layout.css">\n', '').replace('<script src="look.js"></script>\n', '').replace('<script src="layout.js"></script>\n', '').replace('<script src="rooms.js"></script>\n', '');
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('web ->', out);
