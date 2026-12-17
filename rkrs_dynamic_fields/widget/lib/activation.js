define(['./phone.js', './platform.js', './widget-activation.js'], function (phones, platform, activation) {
    'use strict';
    const flows = new WeakMap();
    function flow(widget) {
        if (!flows.has(widget)) {
            flows.set(widget, activation.create(widget, 'rkrs_dynamic_fields', 'system_contact', (contact, signal) =>
                platform.core(widget, '/api/v1/widget/activation', contact ? 'POST' : 'GET',
                    contact && { name: contact.name, phone: contact.phone, consent_version: 'contact-v1', episode: contact.episode, promo_code: contact.promo_code }, signal)));
        }
        return flows.get(widget);
    }

    function mount(widget, target, onSaved, scope) {
        const root = document.createElement('section');
        root.className = 'rkrs-af rkrs-af--single rkrs-af--card';
        root.innerHTML = `
            <div class="rkrs-af__main">
                <div class="rkrs-af__lead"><div class="rkrs-af__cal" aria-label="90 дней"><i></i><b>90</b><span>дней</span></div>
                <div><h2 class="rkrs-af__title">Для активации тестового периода заполните форму</h2><p class="rkrs-af__sub">Займёт полминуты</p></div></div>
                <label class="rkrs-af__field"><span>Имя</span><input class="rkrs-af__input" type="text" data-rkrs="name" autocomplete="given-name" maxlength="512" required></label>
                <label class="rkrs-af__field"><span>Телефон</span>
                    <span class="rkrs-af__phone"><span class="rkrs-af__cc"><span data-code>+7</span><select aria-label="Страна"></select></span>
                    <input type="tel" required autocomplete="tel" aria-label="Телефон" placeholder="(000) 000-00-00"></span>
                    <span class="rkrs-af__hint">Укажите действующий номер: по нему мы сможем помочь с виджетом.</span>
                </label>
                <button class="rkrs-af__promo-toggle" type="button" data-rkrs="promo-toggle">У меня есть промокод</button>
                <label class="rkrs-af__field" data-rkrs="promo-field" hidden><span>Промокод</span>
                    <input class="rkrs-af__input" type="text" data-rkrs="promo" autocomplete="off" autocapitalize="characters" spellcheck="false">
                    <span class="rkrs-af__hint">Если это первый виджет Ракурса в аккаунте, по промокоду партнёр получит ваше имя и телефон.</span>
                </label>
                <button class="rkrs-af__btn" type="button" disabled>Активировать доступ</button>
                <p class="rkrs-af__foot">Нажимая кнопку, вы разрешаете связаться с вами по указанному номеру по вопросам работы виджета.</p>
                <p role="status" aria-live="polite"></p>
            </div>`;
        target.append(root);
        const get = selector => root.querySelector(selector);
        const name = get('[data-rkrs=name]');
        const phone = get('[type=tel]'), select = get('select');
        const submit = get('.rkrs-af__btn'), status = get('[role=status]');
        const controller = flow(widget);
        const activate = controller.bind(root, scope, onSaved);
        if (!activate) return { destroy() { controller.dispose(root); root.remove(); } };
        const promo = get('[data-rkrs=promo]');
        const toggle = get('[data-rkrs=promo-toggle]');
        function revealPromo() {
            toggle.hidden = true;
            get('[data-rkrs=promo-field]').hidden = false;
        }
        toggle.onclick = () => {
            revealPromo();
            promo.focus();
        };
        let saving = false;
        for (const country of phones.countries) select.add(new Option(country.name + ' +' + country.code));
        let country = phones.ru;
        function digits() { return phone.value.replace(/\D/g, ''); }
        function valid() { return digits().length === country.len && Boolean(name.value.trim()); }
        function refresh() { submit.disabled = saving || !valid(); }
        function format(number) {
            country = number.country;
            select.selectedIndex = phones.countries.indexOf(country);
            get('[data-code]').textContent = '+' + country.code;
            phone.placeholder = phones.fmt('0'.repeat(country.len), country.mask);
            const formatted = phones.fmt(number.nat, country.mask);
            if (phone.value !== formatted) phone.value = formatted;
            refresh();
        }
        name.oninput = refresh;
        select.onchange = () => format({ country: phones.countries[select.selectedIndex], nat: digits() });
        phone.onbeforeinput = event => {
            if (event.inputType === 'insertText' && phone.selectionStart === phone.selectionEnd && digits().length === country.len) {
                event.preventDefault();
            }
        };
        phone.oninput = () => format(phones.parse(phone.value, country));
        submit.onclick = async event => {
            event.preventDefault();
            event.stopPropagation();
            if (saving || !valid()) return;
            saving = true;
            refresh();
            status.textContent = 'Проверяем активацию…';
            try {
                const code = promo.value.trim();
                if (code && !/^[A-Za-z0-9-]{3,20}$/.test(code)) {
                    promo.focus();
                    throw Error('Промокод должен содержать от 3 до 20 латинских букв, цифр или дефисов.');
                }
                if (!await activate({ name: name.value.trim(), phone: '+' + country.code + digits(),
                    promo_code: code ? code.toUpperCase() : undefined })) return;
                status.textContent = 'Активация подтверждена. Проверяем срок доступа…';
                onSaved();
            } catch (error) {
                status.textContent = error.message || 'Не удалось активировать доступ. Повторите попытку.';
            } finally {
                saving = false;
                refresh();
            }
        };
        root.onkeydown = event => {
            if (event.key === 'Enter' && event.target.matches('input')) {
                event.preventDefault();
                if (!submit.disabled) submit.click();
            }
        };
        const saved = controller.initial();
        if (saved.promo_code) {
            revealPromo();
            promo.value = saved.promo_code;
        }
        name.value = saved.name || '';
        phone.value = saved.phone || '';
        status.textContent = saved.error || '';
        format(phones.parse(phone.value, country));
        return {
            destroy() { controller.dispose(root); root.remove(); }
        };
    }
    return { watchSettings: activation.watchSettings, showError: activation.showError, mount, flow };
});
