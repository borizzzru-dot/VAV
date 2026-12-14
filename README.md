# VAV

Приложение для прямых звонков, чата и показа экрана с камерой (Windows).

## Скачать
Готовый `VAV.exe` — в разделе [Releases](https://github.com/borizzzru-dot/VAV/releases/latest). Установленная программа обновляется сама: «Настройки → Обновление».

## Сборка из кода
```
npm ci
npx electron-builder --win portable --x64
```

## Свой сервер связи
`vav-server.sh` — для VPS с Ubuntu 24.04: `sudo bash vav-server.sh`.

## Выпуск новой версии
Поднять `version` в `package.json`, обновить `RELEASE.md`, отправить в `main`: сборку и выпуск сделает GitHub Actions.
