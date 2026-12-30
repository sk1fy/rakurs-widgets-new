# График работы

Самостоятельный приватный виджет amoCRM. Продукт в Workforce — `rkrs_work_schedule`.
Для работы нужен настроенный Core. Установка распределения сделок опциональна.

- [widget/script.js](widget/script.js) — календарь, карточка сотрудника, шаблоны и публикация смен.
- [widget/state.js](widget/state.js) — чтение и сохранение данных графика.
- [widget/style.css](widget/style.css) — стили календаря и редакторов.
- [widget/manifest.json](widget/manifest.json) и [widget/i18n/ru.json](widget/i18n/ru.json) — версия, области показа и подписи.

## Сборка

Выполните из этой папки с установленными Python 3 и Node.js.

```sh
python3 pack.py
```

Для загрузки в amoCRM используйте `dist/widget.zip` и `dist/integration.png`.
По умолчанию выбран `https://core.rkrs.ru`. Для другого сервера передайте
`--core-origin https://core.example.test`. Папку результата задаёт `--output`.

## Проверка

В разделе настроек amoCRM откройте «График работы» → «Рабочая область».
Добавьте сотрудника из amoCRM, выберите шаблон, сохраните черновик и опубликуйте
изменения. Чтобы использовать смены при назначении сделок, откройте доступ во
вкладке «Настройки». Затем включите учёт смен в нужных группах второго виджета.

[Установка, общие файлы и тесты](../shared/workforce/README.md) · [Распределение сделок](../rkrs_lead_distribution_v2/README.md)
