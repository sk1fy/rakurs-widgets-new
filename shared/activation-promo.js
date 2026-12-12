(function (factory) {
    if (typeof define === 'function') define([], factory);
    else if (typeof module === 'object' && module.exports) module.exports = factory();
})(function () {
    'use strict';

    const rejected = 'Промокод недействителен. Исправьте его или очистите поле и повторите активацию.';

    function insertBefore(element, prefix = 'rkrs-af') {
        const label = element.ownerDocument.createElement('label');
        label.innerHTML = `
            <span>Промокод партнёра (необязательно)</span>
            <input type="text" data-rkrs="promo_code" autocomplete="off" spellcheck="false" autocapitalize="characters">
            <span>Если вы впервые устанавливаете виджет Ракурса на этот аккаунт и укажете промокод, мы передадим партнёру ваше имя и телефон.</span>`;
        const input = label.querySelector('input');
        if (prefix) {
            label.className = prefix + '__field';
            input.className = prefix + '__input';
        } else {
            label.style.cssText = 'display:grid;gap:6px;margin:12px 0';
        }
        element.before(label);
        return input;
    }

    function invalid(message = rejected) {
        return Object.assign(new Error(message), { code: 'invalid_promo_code' });
    }

    function fields(value = '') {
        if (typeof value !== 'string') throw invalid();
        const code = value.trim();
        if (!code) return {};
        // Validate before uppercasing so Unicode expansions cannot become ASCII codes.
        if (!/^[A-Za-z0-9-]{3,20}$/.test(code)) {
            throw invalid('В промокоде должно быть от 3 до 20 символов. Используйте латинские буквы, цифры и дефис или оставьте поле пустым.');
        }
        return { promo_code: code.toUpperCase() };
    }

    async function check(response, body) {
        if (response.status !== 422) return;
        if (body === undefined) body = await response.json().catch(() => null);
        if (body?.error?.code === 'invalid_promo_code') throw invalid();
    }

    return { insertBefore, fields, check, invalid };
});
