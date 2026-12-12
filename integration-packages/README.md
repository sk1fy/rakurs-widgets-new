# System Check и System Check Loader

Из корня репозитория с Python 3 выполните команду для нужной интеграции.

| Пакет | Команда | Результат относительно каталога пакета |
| --- | --- | --- |
| System Check | `python3 integration-packages/system-check/pack.py` | `dist/widget.zip` с кодом виджета |
| System Check Loader | `python3 integration-packages/system-check-loader/pack.py` | `dist/widget.zip` и `dist/public/` |

Оба пакета берут изображения из [пакета менеджеров](rakurscrm-manager/README.md).
Загрузчик также использует стили и файлы `lib/` из `system-check/widget/`.
Собирайте все исходники из одной ревизии.

Перед установкой загрузчика опубликуйте каталог версии из `dist/public/`,
затем его указатель `release.json`. Проверьте доступность файлов версии
по адресу, который использует загрузчик. Сохраните предыдущие ZIP, каталог
версии и указатель для отката. Упаковщик только создаёт локальные файлы.
