# VAV

**Android:** файл `VAV.apk` из [последнего выпуска](https://github.com/borizzzru-dot/VAV/releases/latest) (Android 10 и новее). Исходный код в папке `android/`: интерфейс в `android/web/`, общее ядро связи то же, что у программы для компьютера.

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
