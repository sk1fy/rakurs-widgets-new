# Виджеты Rakurs

Независимые приложения и установочные пакеты amoCRM. У каждого приложения свои
зависимости и команды; команды ниже выполняются из указанной папки.

| Проект | Назначение и документация | Разработка и проверка |
| --- | --- | --- |
| `rkrs_activity_panel/web-panel/` | [Веб-панель «Контроль активности 2.0» (React)](rkrs_activity_panel/web-panel/README.md) | `npm ci`, `npm run dev:fixtures`, `npm test`, `npm run build` |
| `rkrs_activity_panel/frontend/` | [Прототип аналитики дня, недели и месяца](rkrs_activity_panel/frontend/README.md) | `npm ci`, `npm run dev`, `npm test`, `npm run build` |
| `rkrs_activity_panel/widget-app/` | [MVP виджета сотрудников amoCRM и симулятор](rkrs_activity_panel/widget-app/README.md) | `npm ci`, `npm run dev`, `npm test`, `npm run build:preview` |
| `rkrs_work_schedule/` | [График работы · Workforce](rkrs_work_schedule/README.md) | `python3 pack.py` |
| `rkrs_lead_distribution_v2/` | [Распределение сделок · Workforce](rkrs_lead_distribution_v2/README.md) | `python3 pack.py` |
| `shared/workforce/` | [Общие компоненты и браузерные тесты Workforce](shared/workforce/README.md) | `npm ci`, `npx playwright install chromium`, `npm test` |
| `rkrs_lead_distribution/widget-app/` | [Распределение сделок · прежняя версия](rkrs_lead_distribution/widget-app/README.md) | `npm ci`, `npm run dev`, `npm test`, `npm run build:preview` |
| `rkrs_compact_fields/` | [Удобные поля для карточек amoCRM](rkrs_compact_fields/README.md) | `python3 pack.py` |
| `rkrs_dynamic_fields/` | [Динамические поля для карточек amoCRM](rkrs_dynamic_fields/README.md) | `python3 pack.py` |
| `rkrs_lead_notasks/` | [Контроль карточек без задач](rkrs_lead_notasks/README.md) | `npm test`, `npm run check`; [сборка и подключение](rkrs_lead_notasks/MVP-SETUP.md) |
| `rkrs_client_avatar/` | [Аватар в imBox от Ракурс](rkrs_client_avatar/README.md) | `python3 pack.py` |

Интеграционные пакеты собираются отдельно. См. [кабинет менеджеров](integration-packages/rakurscrm-manager/README.md),
[System Check и System Check Loader](integration-packages/README.md).

Для widget-app нужен Node.js 22.12+. Версии зависимостей и подробные параметры
упаковки указаны в README каждого проекта. Установка пакетов и публикация
ресурсов выполняются отдельно от локальной сборки.

Архитектура активности и открытые задачи собраны в [docs/activity](docs/activity/README.md).
Концепты интерфейсов
сохраняются как исходные материалы. ZIP и каталоги сборки генерируются заново
и не хранятся в Git. Копии изображений внутри `widget/images/` нужны каждому
самостоятельному пакету amoCRM.

Виджеты с входом в компанию из настроек используют
[общий модуль company-entry](shared/company-entry/README.md). При упаковке нужны
`COMPANY_ENTRY_CORE_ORIGIN` и `COMPANY_ENTRY_FRONTEND_ORIGIN` с публичными HTTPS origins.
