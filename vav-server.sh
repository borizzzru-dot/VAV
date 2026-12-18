#!/usr/bin/env bash
# Сервер связи для VAV: знакомство абонентов (PeerJS, TCP 443) и ретранслятор (TURN, 3478).
# Нужен VPS с Ubuntu 24.04 или Debian 12+ и белым IP-адресом.
# Запуск:  sudo bash vav-server.sh            (IP определится сам)
#          sudo bash vav-server.sh 1.2.3.4    (или указать вручную)
#          VAV_PORT=8443 bash vav-server.sh   (если порт 443 занят другой программой)
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Запустите через sudo"; exit 1; }

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq coturn nodejs npm openssl curl iproute2 >/dev/null

LOCAL_IP=$(ip -4 route get 1.1.1.1 | awk '{for(i=1;i<NF;i++) if($i=="src") print $(i+1)}')
IP=${1:-$(curl -4 -fsS --max-time 10 https://api.ipify.org || echo "$LOCAL_IP")}
DIR=/opt/vav
PORT=${VAV_PORT:-443}
if ss -ltn 2>/dev/null | awk '{print $4}' | grep -q ":$PORT\$" && ! systemctl is-active --quiet vav; then echo "Порт $PORT занят другой программой. Запустите так: VAV_PORT=8443 bash vav-server.sh"; exit 1; fi
mkdir -p "$DIR"; cd "$DIR"

# повторный запуск сохраняет прежние ключи, строка подключения не меняется
if [ ! -f secrets ]; then
  printf 'KEY=%s\nUSER_=%s\nPASS=%s\n' "$(openssl rand -hex 12)" "vav$(openssl rand -hex 3)" "$(openssl rand -hex 16)" > secrets
fi
# общий секрет для временных паролей ретранслятора (добавляется и к старой установке)
grep -q '^SECRET=' secrets || printf 'SECRET=%s\n' "$(openssl rand -hex 24)" >> secrets
. ./secrets
if [ ! -f cert.pem ]; then
  openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 3650 \
    -subj "/CN=vav" -addext "subjectAltName=IP:$IP" -keyout key.pem -out cert.pem 2>/dev/null
fi

[ -d node_modules/peer ] || npm install --silent --no-audit --no-fund peer@1 >/dev/null
cat > server.js <<JS
const fs = require('fs');
const { PeerServer } = require('peer');
const crypto = require('crypto');
const app = PeerServer({ port: $PORT, host: '0.0.0.0', path: '/', key: '$KEY', allow_discovery: false,
  ssl: { key: fs.readFileSync('$DIR/key.pem'), cert: fs.readFileSync('$DIR/cert.pem') } });
// временные данные для ретранслятора: приложению не нужно хранить постоянный пароль
const hits = new Map();
setInterval(() => hits.clear(), 60000).unref();
app.get('/vav/turn', (req, res) => {
  const n = (hits.get(req.ip) || 0) + 1; hits.set(req.ip, n);
  res.set({ 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }); // приложение запрашивает с другого источника
  if (n > 20) return res.status(429).json({ error: 'slow down' });
  if (req.query.key !== '$KEY') return res.status(403).json({ error: 'bad key' });
  const ttl = 6 * 3600, user = String(Math.floor(Date.now() / 1000) + ttl);
  const pass = crypto.createHmac('sha1', '$SECRET').update(user).digest('base64');
  res.json({ u: user, w: pass, ttl, t: 3478 });
});
// push-канал (как ntfy, но внутри VAV): приложение держит это соединение, собеседник шлёт сигнал без содержимого
const subs = new Map(), last = new Map(), wakes = new Map();
setInterval(() => wakes.clear(), 60000).unref();
const topicOk = (t) => /^[a-f0-9]{32}\$/.test(t || '');
app.get('/vav/push', (req, res) => {
  if (req.query.key !== '$KEY' || !topicOk(req.query.t)) return res.status(403).end();
  const t = req.query.t;
  res.set({ 'Cache-Control': 'no-store', 'Content-Type': 'text/event-stream', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  if (!subs.has(t)) subs.set(t, new Set());
  subs.get(t).add(res);
  res.write('retry: 5000\n\n');
  const l = last.get(t);
  if (l && Date.now() - l.at < 15 * 60000) { res.write('data: ' + JSON.stringify({ k: l.k }) + '\n\n'); last.delete(t); }
  const hb = setInterval(() => res.write(': \n\n'), 25000);
  req.on('close', () => { clearInterval(hb); const s = subs.get(t); if (s) { s.delete(res); if (!s.size) subs.delete(t); } });
});
app.get('/vav/wake', (req, res) => {
  res.set({ 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
  const n = (wakes.get(req.ip) || 0) + 1; wakes.set(req.ip, n);
  if (n > 60) return res.status(429).json({ error: 'slow down' });
  if (req.query.key !== '$KEY' || !topicOk(req.query.t)) return res.status(403).json({ error: 'bad request' });
  const k = req.query.k === 'call' ? 'call' : 'msg', s = subs.get(req.query.t);
  if (s && s.size) { s.forEach((r) => r.write('data: ' + JSON.stringify({ k }) + '\n\n')); return res.json({ ok: true, live: s.size }); }
  last.set(req.query.t, { k, at: Date.now() }); // телефон на связи не был: покажем сигнал, когда он подключится (до 15 минут)
  res.json({ ok: true, live: 0 });
});
JS

id vav >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin vav
chown -R root:vav "$DIR"; chmod 750 "$DIR"; chmod 640 key.pem secrets server.js

EXT="$IP"; [ "$IP" != "$LOCAL_IP" ] && EXT="$IP/$LOCAL_IP"
cat > /etc/turnserver.conf <<CONF
listening-port=3478
external-ip=$EXT
min-port=49160
max-port=49300
fingerprint
lt-cred-mech
realm=vav
user=$USER_:$PASS
use-auth-secret
static-auth-secret=$SECRET
user-quota=20
total-quota=400
no-tls
no-dtls
no-cli
no-multicast-peers
# ретранслятор не должен давать доступ во внутреннюю сеть сервера
allowed-peer-ip=$LOCAL_IP
denied-peer-ip=0.0.0.0-0.255.255.255
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=100.64.0.0-100.127.255.255
denied-peer-ip=127.0.0.0-127.255.255.255
denied-peer-ip=169.254.0.0-169.254.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.168.0.0-192.168.255.255
CONF
[ -f /etc/default/coturn ] && sed -i 's/^#\?TURNSERVER_ENABLED=.*/TURNSERVER_ENABLED=1/' /etc/default/coturn

cat > /etc/systemd/system/vav.service <<UNIT
[Unit]
Description=VAV signaling
After=network-online.target
[Service]
User=vav
WorkingDirectory=$DIR
ExecStart=$(command -v node) $DIR/server.js
AmbientCapabilities=CAP_NET_BIND_SERVICE
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
UNIT

if [ -z "${VAV_NO_START:-}" ]; then
  if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
    ufw allow $PORT/tcp >/dev/null; ufw allow 3478 >/dev/null; ufw allow 49160:49300/udp >/dev/null
  fi
  systemctl daemon-reload
  systemctl enable --now vav coturn >/dev/null 2>&1
  systemctl restart vav coturn
  sleep 3
  systemctl is-active --quiet vav || { echo "Не запустился сервер знакомств: journalctl -u vav"; exit 1; }
  systemctl is-active --quiet coturn || { echo "Не запустился ретранслятор: journalctl -u coturn"; exit 1; }
fi

FP="sha256/$(openssl x509 -in cert.pem -outform DER | openssl dgst -sha256 -binary | base64)"
CONN="VAV1:$(printf '{"h":"%s","p":%s,"k":"%s","f":"%s","u":"%s","w":"%s","t":3478}' "$IP" "$PORT" "$KEY" "$FP" "$USER_" "$PASS" | base64 -w0)"
echo "$CONN" > connection.txt; chmod 600 connection.txt
echo
echo "Готово. Вставьте эту строку в VAV у ОБОИХ: Настройки → Сеть → Строка подключения"
echo
echo "$CONN"
echo
echo "Никому постороннему её не передавайте. Открытые порты: $PORT/tcp, 3478/tcp+udp, 49160-49300/udp."
