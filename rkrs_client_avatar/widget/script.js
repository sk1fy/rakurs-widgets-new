define([
    './lib/app/api.js?v=2.0.11',
    './lib/app/inbox.js?v=2.0.11',
    './lib/app/access.js?v=2.0.11',
    './lib/app/notice.js?v=2.0.11',
    './lib/shared/rkrs_activation_form.js?v=2.0.11',
    './lib/platform.js?v=2.0.11',
    './lib/account-license.js?v=2.0.11',
    './lib/widget-activation.js?v=2.0.11'
], function (createApi, createInbox, Access, createNotice, ActivationForm, Platform, accountLicense, WidgetActivation) {
    return function () {
        var self = this;

        var api = createApi(function (url, options) { return fetch(url, options); });
        var inbox = null;
        var observer = null;
        var access = null;
        var notice = null;
        var summaryWrap = null;
        var closeSettings = function () {};
        var settingsTarget = null;
        var flow = WidgetActivation.create(self, 'rkrs_client_avatar', 'config', (contact, signal) => Platform.activation(self, contact, true, signal));

        function version() {
            try { return typeof self.get_version === 'function' ? String(self.get_version() || '') : ''; } catch (e) { return ''; }
        }

        function assetPath(p) {
            var path = '';
            try { path = self.params.path || self.params.cdn_path || self.get_settings().path || ''; } catch (e) {}
            return path + '/' + p;
        }

        function includeCSS() {
            var v = version();
            var href = assetPath('style.css') + (v ? '?v=' + encodeURIComponent(v) : '');
            var existing = document.getElementById('rkrs-client-avatar-style');
            if (existing) {
                if (existing.getAttribute('href') !== href) existing.setAttribute('href', href);
                return;
            }
            var link = document.createElement('link');
            link.id = 'rkrs-client-avatar-style';
            link.rel = 'stylesheet';
            link.type = 'text/css';
            link.href = href;
            document.head.appendChild(link);
        }

        function isInstalled() {
            try { return self.get_settings()?.active === 'Y'; } catch (_) { return false; }
        }

        // Администратор или владелец аккаунта — как в «Динамических полях» и «Счётчике» (user_rights.is_admin / is_owner).
        function isAdmin() {
            try {
                var rights = window.APP.constant('user_rights') || {};
                return [true, 1, '1', 'Y'].indexOf(rights.is_admin) !== -1 || [true, 1, '1', 'Y'].indexOf(rights.is_owner) !== -1;
            } catch (e) {
                return false;
            }
        }

        function accessStatus() {
            return access ? access.getStatus() : 'checking';
        }

        function onAccessChange() {
            var status = accessStatus();
            if (status === 'active') {
                if (!inbox) inbox = createInbox({ api: api });
                inbox.scan();
            } else if (inbox) {
                inbox.stop();
                inbox = null;
            }
            if (notice) notice.sync(status);
            if (summaryWrap && document.body.contains(summaryWrap)) summaryWrap.innerHTML = summaryHtml(version(), accessStatus());
        }

        // Один обработчик на вкладку. Подмена — сразу в колбэке наблюдателя, до отрисовки кадра:
        // иначе после перерисовки строки на миг мелькает аватар сотрудника.
        function start() {
            if (!access) {
                notice = createNotice({ isAdmin: isAdmin, reinstallUrl: Access.REINSTALL_URL });
                access = Access.createAccess(self, onAccessChange, flow.status);
                observer = new MutationObserver(function () { if (inbox) inbox.scan(); notice.sync(accessStatus()); });
                observer.observe(document.body, { childList: true, subtree: true });
                access.start();
            }
            onAccessChange();
        }

        function stop() {
            if (observer) observer.disconnect();
            observer = null;
            if (inbox) inbox.stop();
            inbox = null;
            if (access) access.stop();
            access = null;
            if (notice) notice.sync('active');
            notice = null;
        }

        // Окно виджета в amoМаркете после активации — «Меню amo», как у «Счётчика недозвонов» (стандарт упаковки),
        // без «Оплачено до» и «Продлить»: виджет FREE. Контакты и реквизиты — те же, что в описании при установке.
        var CONTACTS = {
            messengers: [
                { key: 'tg', name: 'Telegram', url: 'https://t.me/+79214377886' },
                { key: 'wa', name: 'WhatsApp', url: 'https://wa.me/79214377886' },
                { key: 'max', name: 'Max', url: 'https://max.ru/u/f9LHodD0cOKGsdNZ1wo62jq1Vc9g9x8nEG5LqNwpXJVaDLosI7e00Zfh9lU' },
                { key: 'vk', name: 'VK', url: 'https://vk.me/rakurs_rosta' }
            ],
            phone: '+7 (921) 437-78-86',
            phoneHref: '+79214377886',
            email: 'amo@rkrs.ru',
            site: 'https://rkrs.ru/?utm_source=amocrm&utm_medium=widget&utm_campaign=client_avatar&utm_content=settings',
            policy: 'https://rkrs.ru/policy',
            legal: 'ИП Шумилов Максим Львович · ИНН 371501428560 · ОГРНИП 316370200076776'
        };

        function esc(t) {
            return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
        }

        var VIDEO_ID = 'j7qTE9VDkXxqeWUnNbXz62'; // полное видео «Как это работает», Kinescope

        function link(url, text, cls) {
            return '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer"' + (cls ? ' class="' + cls + '"' : '') + '>' + esc(text) + '</a>';
        }

        function summaryHtml(ver, status) {
            var msgs = CONTACTS.messengers.map(function (m) { return link(m.url, m.name, 'rkrs-cav-msg rkrs-cav-msg-' + m.key); }).join('');
            // Обычный 401 при установке не подтверждает отзыв OAuth.
            var reinstall = status === 'oauth_revoked' && isAdmin()
                ? '<div class="rkrs-cav-block rkrs-cav-bad"><h2>Требуется переустановка виджета</h2>' +
                  '<p>Core отклонил подключение. Переустановите виджет для этого аккаунта.</p>' +
                  '<p>' + link(Access.REINSTALL_URL, 'Восстановить виджет', 'rkrs-cav-restore') + '</p></div>'
                : '';
            return '<section class="rkrs-cav-sum">' + reinstall +
                '<div class="rkrs-cav-block"><h2>Доступ активирован</h2>' +
                '<p class="rkrs-cav-sub">В списке бесед imBox — фото и имя клиента, даже если последним ответил менеджер. ' +
                'Нет фото — кружок с инициалами.</p></div>' +
                // Полное видео «Как это работает» — и в окне установки, и здесь, после установки (Максим 28.11.2026).
                // Только плеер Kinescope, без подписей (Максим 28.11.2026: «Открыть видео в новой вкладке» не согласовывали).
                '<div class="rkrs-cav-block"><h3>Как это работает</h3>' +
                '<div class="rkrs-cav-video"><iframe src="https://kinescope.io/embed/' + VIDEO_ID + '?autoplay=0" title="Аватар в imBox: как это работает" ' +
                'allow="fullscreen; picture-in-picture; encrypted-media" allowfullscreen frameborder="0"></iframe></div></div>' +
                '<div class="rkrs-cav-block"><h3>Связаться с нами</h3>' +
                '<p class="rkrs-cav-sub">Поможем настроить amoCRM под ваши задачи — напишите в любой мессенджер.</p>' +
                '<div class="rkrs-cav-msgs">' + msgs + '</div>' +
                '<p class="rkrs-cav-contacts">' + link('tel:' + CONTACTS.phoneHref, CONTACTS.phone) + ' · ' +
                link('mailto:' + CONTACTS.email, CONTACTS.email) + ' · ' + link(CONTACTS.site, 'rkrs.ru') + '</p></div>' +
                '<div class="rkrs-cav-legal"><p>' + esc(CONTACTS.legal) + '</p>' +
                '<p>' + link(CONTACTS.policy, 'Политика конфиденциальности') + ' · Версия ' + esc(ver || '—') + '</p></div>' +
                '</section>';
        }

        function showSummary(wrap) {
            if (!wrap.isConnected) return;
            summaryWrap = wrap;
            onAccessChange();
        }

        self.callbacks = {
            render: function () {
                includeCSS();
                if (isInstalled()) start();
                return true;
            },

            init: function () {
                flow.background();
                if (isInstalled()) void accountLicense.sync(self, Platform.coreOrigin);
                return true;
            },

            onInstall: function () {
                flow.installed();
                void accountLicense.sync(self, Platform.coreOrigin, true);
                return true;
            },

            bind_actions: function () {
                return true;
            },

            settings: function (modalBody) {
                includeCSS();
                var modal = modalBody && modalBody.jquery ? modalBody[0] : modalBody;
                if (modal && settingsTarget === modal && closeSettings.attached()) return true;
                closeSettings();
                settingsTarget = modal;
                summaryWrap = null;
                if (!modal) return true;
                closeSettings = WidgetActivation.freeSettings(self, modal, flow, ActivationForm, 'rkrs-cav-settings', function (wrap) {
                    if (isInstalled()) {
                        if (access) void access.refresh();
                        else start();
                    }
                    showSummary(wrap);
                }, isAdmin() && Access.REINSTALL_URL);
                return true;
            },

            onSave: function () {
                return true;
            },

            destroy: function () {
                settingsTarget = null;
                closeSettings();
                flow.close();
                summaryWrap = null;
                stop();
            }
        };

        return this;
    };
});
