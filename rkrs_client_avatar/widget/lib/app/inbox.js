// Список бесед imBox: вместо аватара автора последнего сообщения (часто — сотрудника) ставим клиента.
// Данные — из ответа /ajax/v4/inbox/list, который amoCRM загружает сам: там у каждой беседы contact.name и contact.profile_avatar.
// Свой запрос делаем, только если строка есть на экране, а её беседы в перехваченных ответах нет
// (виджет загрузился позже списка или беседа пришла по сокету) — тот же адрес, через ограничитель, не чаще раза в 20 с.
(function (root, factory) {
    if (typeof define === 'function' && define.amd) define(['./logic.js'], factory);
    else if (typeof module === 'object' && module.exports) module.exports = factory(require('./logic.js'));
})(this, function (L) {
    'use strict';

    var ITEM = '[id^="inbox-notification-"][data-id]';
    var BOX = '.notification-inner__avatar';
    var CHIP = '.notification-inner__title_message_talk-id';
    var REFRESH_GAP = 20000;
    var HOOK = '__rkrsClientAvatarHook';

    // Перехват ставим один раз на вкладку; при повторном render меняем только получателя.
    function installHooks(onPayload) {
        var state = window[HOOK];
        if (state) { state.cb = onPayload; return state; }
        state = window[HOOK] = { cb: onPayload, urls: [] };

        function deliver(url, data) {
            if (!data || !state.cb) return;
            if (state.urls.indexOf(url) === -1) { state.urls.push(url); if (state.urls.length > 10) state.urls.shift(); }
            try { if (state.cb) state.cb(data); } catch (e) {}
        }

        var origOpen = XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open = function (method, url) {
            try {
                if (state.cb && L.isListUrl(url)) {
                    var xhr = this;
                    xhr.addEventListener('load', function () {
                        try {
                            if (xhr.status !== 200) return;
                            var data = xhr.responseType === 'json' ? xhr.response
                                : (xhr.responseType === '' || xhr.responseType === 'text') ? JSON.parse(xhr.responseText) : null;
                            deliver(String(url), data);
                        } catch (e) {}
                    });
                }
            } catch (e) {}
            return origOpen.apply(this, arguments);
        };

        if (typeof window.fetch === 'function') {
            var origFetch = window.fetch;
            window.fetch = function (input) {
                var p = origFetch.apply(this, arguments);
                try {
                    var url = typeof input === 'string' ? input : (input && input.url);
                    if (state.cb && L.isListUrl(url)) {
                        p.then(function (r) {
                            if (!r || r.status !== 200) return;
                            r.clone().json().then(function (d) { deliver(String(url), d); }).catch(function () {});
                        }).catch(function () {});
                    }
                } catch (e) {}
                return p;
            };
        }
        return state;
    }

    // Адреса списка, которые amoCRM уже загрузил до виджета (из журнала загрузок браузера).
    function loadedListUrls() {
        try {
            return performance.getEntriesByType('resource')
                .map(function (e) { return e.name; })
                .filter(L.isListUrl)
                .slice(-3);
        } catch (e) { return []; }
    }

    return function createInbox(deps) {
        var api = deps.api;
        var talks = {};          // id беседы → { name, avatar }
        var tried = {};          // беседы, которые уже искали своим запросом и не нашли
        var lastRefresh = -Infinity;
        var refreshing = false;
        var stopped = false;
        var hook = installHooks(onPayload);

        function onPayload(data) {
            var found = L.extractTalks(data);
            for (var id in found) talks[id] = found[id];
            if (!stopped) scan();
        }

        function initialsNode(info) {
            var span = document.createElement('span');
            span.className = 'rkrs-cav-initials';
            span.textContent = L.initials(info.name);
            span.style.backgroundColor = L.colorFor(info.name);
            span.setAttribute('data-rkrs-cav', 'i:' + info.name);
            return span;
        }

        function apply(box, info) {
            var key = info.avatar ? 'a:' + info.avatar : 'i:' + info.name;
            var mine = box.querySelector('[data-rkrs-cav]');
            if (mine && mine.getAttribute('data-rkrs-cav') === key) return;
            // amoCRM уже показывает этого клиента — не трогаем.
            if (info.avatar && !mine) {
                var own = box.querySelector('img');
                if (own && own.getAttribute('src') === info.avatar && box.children.length === 1) return;
            }
            var node;
            if (info.avatar) {
                node = document.createElement('img');
                node.className = 'rkrs-cav-img';
                node.alt = info.name;
                node.setAttribute('data-rkrs-cav', key);
                node.onerror = function () {
                    // Фото в мессенджере устарело — запоминаем и рисуем инициалы.
                    info.avatar = '';
                    if (node.parentNode === box) box.replaceChild(initialsNode(info), node);
                };
                node.src = info.avatar;
            } else {
                node = initialsNode(info);
            }
            if (mine) mine.remove();
            box.appendChild(node);
            box.classList.add('rkrs-cav-box');
        }

        // Имя клиента — серым рядом с номером беседы «A90247» (Максим 25.11.2026): высота строки не меняется,
        // превью «Irina: …» остаётся — видно, кто из сотрудников ответил.
        function applyName(el, info) {
            if (!info.name) return;
            var chip = el.querySelector(CHIP);
            if (!chip || !chip.parentNode) return;
            var mine = chip.parentNode.querySelector('.rkrs-cav-name');
            if (mine && mine.textContent === info.name && mine.previousElementSibling === chip) return;
            if (mine) mine.parentNode.removeChild(mine);
            var span = document.createElement('span');
            span.className = 'rkrs-cav-name';
            span.textContent = info.name;
            span.title = info.name;
            chip.parentNode.insertBefore(span, chip.nextSibling);
        }

        function refresh(missing) {
            if (refreshing || api.isStopped()) return;
            var t = Date.now();
            if (t - lastRefresh < REFRESH_GAP) return;
            lastRefresh = t;
            refreshing = true;
            var urls = hook.urls.length ? hook.urls.slice(-1) : loadedListUrls();
            if (!urls.length) urls = [L.DEFAULT_LIST_URL];
            if (urls.indexOf(L.DEFAULT_LIST_URL) === -1) urls.push(L.DEFAULT_LIST_URL);
            var chain = Promise.resolve();
            urls.slice(-3).forEach(function (u) {
                chain = chain.then(function () {
                    if (stopped || missing.every(function (id) { return talks[id]; })) return;
                    return api.get(u).then(function (d) { onPayload(d); }).catch(function () {});
                });
            });
            chain.then(function () {
                missing.forEach(function (id) { if (!talks[id]) tried[id] = true; });
                refreshing = false;
                if (!stopped) scan();
            });
        }

        function scan() {
            if (stopped) return;
            var items = document.querySelectorAll(ITEM);
            if (!items.length) return;
            var missing = [];
            for (var i = 0; i < items.length; i++) {
                var el = items[i];
                var id = el.getAttribute('data-id');
                var info = talks[id];
                if (!info) { if (!tried[id]) missing.push(id); continue; }
                var box = el.querySelector(BOX);
                if (box) apply(box, info);
                applyName(el, info);
            }
            if (missing.length) refresh(missing);
        }

        return {
            scan: scan,
            stop: function () {
                stopped = true;
                if (hook.cb !== onPayload) return;
                hook.cb = null;
                document.querySelectorAll('.rkrs-cav-name, [data-rkrs-cav]').forEach(node => node.remove());
                document.querySelectorAll('.rkrs-cav-box').forEach(box => box.classList.remove('rkrs-cav-box'));
            }
        };
    };
});
