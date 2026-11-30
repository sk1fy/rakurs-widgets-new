# Аватар в imBox от Ракурс

Бесплатный виджет `rkrs_client_avatar` показывает фото и имя клиента в списке
бесед imBox. Если фото нет, виджет показывает инициалы.

## Сборка

Из этого каталога запустите `python3 pack.py`. Установочный архив появится
в `dist/widget.zip`. Сборка использует `https://core.rkrs.ru`. Для тестового
окружения задайте `WIDGET_CORE_ORIGIN` с публичным HTTPS origin Core.

## Подключение к Platform

1. Зарегистрируйте в технической админке Core OAuth-интеграцию amoCRM.
   Redirect URI для основного окружения — `https://core.rkrs.ru/oauth/amocrm/callback`.
2. В кабинете менеджеров свяжите внутренний UUID Core с карточкой продукта
   `rkrs_client_avatar`. В карточке укажите линейку FREE и политику `free`.
   Проверьте, что Platform подтвердила привязку.
3. Загрузите ZIP в ту же интеграцию amoCRM и выполните штатную установку.
   Откройте настройки виджета и активируйте доступ, указав телефон.
4. Проверьте, что в кабинете появилась установка с контактом активации,
   а в списке бесед imBox отображаются фото и имена клиентов.

Для настройки OAuth и привязки см. [инструкцию Platform V1](https://github.com/sk1fy/amocrm-pro/blob/main/docs/runbooks/platform-v1.md).
Браузер обращается к Core по маршрутам `/api/v1/widget/connection`,
`/api/v1/widget/activation` и `/api/v1/widget/account-license`.
Прокси должен пропускать запросы и CORS preflight с домена аккаунта amoCRM.
Временный сбой Core не мешает подстановке фото и имён в imBox.
