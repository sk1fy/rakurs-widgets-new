# Виджеты Rakurs

Независимые приложения и установочные пакеты amoCRM. У каждого приложения свои
зависимости и команды; команды ниже выполняются из указанной папки.

| Проект | Назначение и документация | Разработка и проверка |
| --- | --- | --- |
| `rkrs_activity_panel/web-panel/` | [Веб-панель «Контроль активности 2.0» (React)](rkrs_activity_panel/web-panel/README.md) | `npm ci`, `npm run dev:fixtures`, `npm test`, `npm run build` |
| `rkrs_activity_panel/frontend/` | [Прототип аналитики дня, недели и месяца](rkrs_activity_panel/frontend/README.md) | `npm ci`, `npm run dev`, `npm test`, `npm run build` |
| `rkrs_activity_panel/widget-app/` | [MVP виджета сотрудников amoCRM и симулятор](rkrs_activity_panel/widget-app/README.md) | `npm ci`, `npm run dev`, `npm test`, `npm run build:preview` |
| `rkrs_lead_distribution/widget-app/` | [Рабочий виджет распределения](rkrs_lead_distribution/widget-app/README.md) | `npm ci`, `npm run dev`, `npm test`, `npm run build:preview` |
| `rkrs_compact_fields/` | Удобные поля для карточек amoCRM | `python3 pack.py` |
| `rkrs_dynamic_fields/` | [Динамические поля для карточек amoCRM](rkrs_dynamic_fields/README.md) | `python3 pack.py` |
| `rkrs_lead_notasks/` | [Контроль карточек без задач](rkrs_lead_notasks/README.md) | `npm test`, `npm run check`; [сборка и подключение](rkrs_lead_notasks/MVP-SETUP.md) |
| `rkrs_client_avatar/` | [Аватар в imBox от Ракурс](rkrs_client_avatar/README.md) | `python3 pack.py` |

Для widget-app нужен Node.js 22.12+. Версии зависимостей и подробные параметры
упаковки указаны в README каждого проекта. Установка пакетов и публикация
ресурсов выполняются отдельно от локальной сборки.

Архитектура активности и открытые задачи собраны в [docs/activity](docs/activity/README.md).
`design/` и концепты интерфейсов
сохраняются как исходные материалы. ZIP и каталоги сборки генерируются заново
и не хранятся в Git. Копии изображений внутри `widget/images/` нужны каждому
самостоятельному пакету amoCRM.

Виджеты с входом в компанию из настроек используют
[общий модуль company-entry](shared/company-entry/README.md). При упаковке нужны
`COMPANY_ENTRY_CORE_ORIGIN` и `COMPANY_ENTRY_FRONTEND_ORIGIN` с публичными HTTPS origins.

## Промокод при активации

В «Динамических полях», «Удобных полях», «Аватаре в imBox», панели активности
и обоих пакетах `system-check` есть необязательное поле промокода партнёра.
При первой установке на новый аккаунт с промокодом партнёр получит имя
и телефон пользователя. Форма предупреждает об этом перед отправкой.

Сборщики включают [общий модуль](shared/activation-promo.js) в пакет или
в файлы загрузчика. Виджет принимает от 3 до 20 латинских букв, цифр и
дефисов и отправляет `promo_code` в верхнем регистре в
`POST /api/v1/widget/activation`. Пустое поле пропускается. После ответа
`422 invalid_promo_code` исправьте код или удалите его и повторите отправку.
Форма сохранит контакт. Виджет не отправит запрос без кода автоматически.

Для проверки всех форм в DOM из корня репозитория выполните
`npm ci --prefix rkrs_activity_panel/widget-app` и
`node --test shared/activation-promo.test.cjs`. Тесты используют jsdom
из зависимостей панели активности и имитируют ответы amoCRM и Core.
