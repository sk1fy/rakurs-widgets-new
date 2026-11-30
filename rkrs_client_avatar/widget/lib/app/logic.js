// Чистая логика «Аватара клиента»: разбор ответа списка imBox, инициалы, цвет кружка. Без DOM — проверяется тестами.
(function (root, factory) {
    if (typeof define === 'function' && define.amd) define([], factory);
    else if (typeof module === 'object' && module.exports) module.exports = factory();
})(this, function () {
    'use strict';

    // Список бесед imBox amoCRM грузит отсюда (и при прокрутке — с page=2, 3 …).
    var LIST_RE = /\/ajax\/v4\/inbox\/list(\?|$)/;
    var DEFAULT_LIST_URL = '/ajax/v4/inbox/list?limit=50&order%5Bsort_by%5D=last_message_at&order%5Bsort_type%5D=desc&filter%5Bstatus%5D%5B0%5D=opened';

    var COLORS = ['#2f8f88', '#3b82c4', '#7b61c9', '#c2577a', '#d07a2c', '#4b9b4f', '#5a6f86', '#a8862d'];

    function isListUrl(url) {
        return LIST_RE.test(String(url || ''));
    }

    // Аватар клиента — только из мессенджера (amojo). Аватар сотрудника (/v3/users/…/avatar) клиенту не подставляем.
    // data:image — встроенная картинка (слайды для Маркета рисует этот же код), сотрудником быть не может.
    function clientAvatar(url) {
        url = String(url || '');
        if (/^data:image\//.test(url)) return url;
        if (!/^https?:\/\//.test(url)) return '';
        if (/\/v3\/users\//.test(url)) return '';
        return url;
    }

    // Ответ /ajax/v4/inbox/list → { id беседы: { name, avatar } }. Беседы без контакта пропускаем — их не трогаем.
    function extractTalks(payload) {
        var out = {};
        var talks = (payload && payload._embedded && payload._embedded.talks) || [];
        if (!Array.isArray(talks)) return out;
        talks.forEach(function (t) {
            if (!t || t.id == null || !t.contact) return;
            var name = String(t.contact.name || '').trim();
            var avatar = clientAvatar(t.contact.profile_avatar);
            if (!name && !avatar) return;
            out[String(t.id)] = { name: name, avatar: avatar };
        });
        return out;
    }

    // «Ольга (макс)» → «О», «Илья Сдобнов» → «ИС». Скобки и знаки отбрасываем.
    function initials(name) {
        var words = String(name || '').replace(/\([^)]*\)/g, ' ').split(/[^0-9A-Za-zА-Яа-яЁё]+/).filter(Boolean);
        if (!words.length) return '?';
        var s = words[0].charAt(0) + (words.length > 1 ? words[1].charAt(0) : '');
        return s.toUpperCase();
    }

    // Один и тот же клиент — всегда один цвет.
    function colorFor(name) {
        var s = String(name || ''), h = 0;
        for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
        return COLORS[h % COLORS.length];
    }

    return {
        DEFAULT_LIST_URL: DEFAULT_LIST_URL,
        isListUrl: isListUrl,
        clientAvatar: clientAvatar,
        extractTalks: extractTalks,
        initials: initials,
        colorFor: colorFor
    };
});
