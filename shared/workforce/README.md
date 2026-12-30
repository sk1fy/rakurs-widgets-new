# Общие компоненты Workforce

[График работы](../../rkrs_work_schedule/README.md) и
[Распределение сделок](../../rkrs_lead_distribution_v2/README.md) собираются
независимо. Для каждой сборки достаточно каталога выбранного виджета и
`shared/workforce`. Внутри ZIP один AMD-модуль с локальными стилями и изображениями.
Оба пакета используют области `settings` и `advanced_settings`.

| Файл | Назначение |
| --- | --- |
| `pack_widget.py` | Собирает AMD-модуль, проверяет синтаксис JavaScript, логотипы и архив |
| `sdk.js` | Обрабатывает открытие и закрытие виджета в amoCRM |
| `core.js`, `activation.js` | Вызывают Core через `$authorizedAjax` и обрабатывают активацию установки |
| `workspace.js`, `style.css` | Общая оболочка, выбор сотрудников, формы, загрузка и сохранение |
| `check.cjs` | Проверяет архивы, активацию, интерфейс и ошибки на локальном стенде |

Каждый `widget/script.js` реализует свою функцию `createWorkspace`.
Функции `screenState` и `configuration` в `widget/state.js` определяют данные
конкретного продукта. Общий код включается на этапе сборки. В `dist` попадают
готовые артефакты, их можно пересобрать из исходников без бэкенд-репозитория.

## Подключение

Для каждой установки создайте собственную приватную интеграцию, загрузите
её архив и логотип. Привяжите UUID интеграции Core к нужному продукту Platform,
настройте доступ, OAuth и соответствующий сервис в Core.

| Продукт | Сервис Core | Префикс API |
| --- | --- | --- |
| `rkrs_work_schedule` | `workforce-schedule` | `/api/v1/widget/workforce/schedule/` |
| `rkrs_lead_distribution` | `workforce-distribution` | `/api/v1/widget/workforce/distribution/` |

Для стандартной сборки redirect URI — `https://core.rkrs.ru/oauth/amocrm/callback`,
адрес отключения — `https://core.rkrs.ru/oauth/amocrm/disconnect`.
Пройдите авторизацию через `/oauth/amocrm/start?integration_code=КОД_ИНТЕГРАЦИИ`.
Для другого сервера укажите его адрес через `--core-origin` или переменную
`WORKFORCE_CORE_ORIGIN` при сборке и замените домен в настройках интеграции.

В реальном аккаунте необходим развёрнутый сервис Workforce. Инструкции по
миграциям, доступу и включению назначения находятся в репозитории
`amocrm-pro` в `docs/runbooks/workforce.md`. Секреты хранятся на сервере.

## Браузерные тесты

Из этой папки выполните команды с Node.js 20+ и установленными Python 3 и unzip.

```sh
npm ci
npx playwright install chromium
npm test
```

Для проверки одного виджета выполните `npm test -- schedule` или
`npm test -- distribution`. Можно использовать установленный браузер через
`CHROME_CHANNEL=chrome npm test`. Тесты собирают временные ZIP для тестового
адреса, загружают их через RequireJS и имитируют ответы Core в Chromium.
Сетевые обращения перехватываются, реальные сделки и архивы в `dist` остаются без изменений.
