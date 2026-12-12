const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const script = readFileSync(require.resolve('../widget/script.js'), 'utf8');

function setupSettings(activate) {
    const stored = new Map();
    const requests = [];
    const forms = [];
    const panels = [];
    let sequence = 0;
    let saveClicks = 0;
    let showSave = true;
    let showDisable = false;
    const marker = { dispatchEvent() {} };
    const save = {
        getAttribute: () => null,
        click() {
            saveClicks++;
            sdk.get_settings = () => ({ active: 'Y', activation_changed: marker.value });
        },
    };
    const modal = {
        classList: { add() {}, remove() {} },
        closest() { return this; },
        appendChild(panel) { panels.push(panel); },
        querySelector(selector) {
            if (selector === 'input[name="activation_changed"]') return marker;
            if (selector === '.js-widget-disable') return showDisable ? {} : null;
            return showSave && selector.includes('js-widget-save') ? save : null;
        },
    };
    const sdk = { get_settings: () => ({ active: 'Y' }) };
    vm.runInNewContext(script, {
        define: (_, factory) => factory(
            {},
            () => ({}),
            {
                activation: async (_, __, contact) => {
                    requests.push(contact ? 'POST' : 'GET');
                    return activate(contact);
                },
                createAccess: () => ({ start() {}, refresh() {}, getStatus: () => 'active' }),
            },
            {},
            { mount: (host, submit, success, saved) => forms.push({ submit, success, saved }) },
        ).call(sdk),
        document: {
            getElementById: () => ({ getAttribute: () => '/style.css' }),
            createElement: () => ({
                isConnected: true,
                remove() { this.isConnected = false; },
                appendChild() {},
            }),
        },
        Event,
        MutationObserver: class { observe() {} disconnect() {} },
        window: {
            APP: { constant: (key) => ({ id: key === 'account' ? 1 : 2 }) },
            addEventListener() {},
            crypto: { randomUUID: () => String(++sequence) },
            sessionStorage: {
                getItem: (key) => stored.get(key),
                setItem: (key, value) => stored.set(key, value),
                removeItem: (key) => stored.delete(key),
            },
        },
    });
    return {
        sdk, stored, requests, forms, panels,
        get saveClicks() { return saveClicks; },
        showInstalledControls() { showSave = false; showDisable = true; },
        async open() {
            sdk.callbacks.settings(modal);
            await new Promise((resolve) => setImmediate(resolve));
        },
    };
}

test('an installed widget submits to Core without closing amoCRM settings and restores a failed attempt', async () => {
    let installed = false;
    let rejectContact = true;
    const settings = setupSettings(async (contact) => {
        if (contact && rejectContact) throw new Error('Код запроса: test-id');
        if (contact) installed = true;
        return installed;
    });
    const { sdk, stored, requests, forms, panels } = settings;
    const contact = { name: 'Тест', phone: '+79001234567' };
    await settings.open();
    await assert.rejects(forms[0].submit(contact), /test-id/);

    await settings.open();
    assert.equal(forms[1].saved.name, contact.name);
    assert.equal(forms[1].saved.phone, contact.phone);
    assert.equal(forms[1].saved.error, 'Код запроса: test-id');

    rejectContact = false;
    await forms[1].submit(contact);
    forms[1].success();
    assert.equal(settings.saveClicks, 0);
    assert.equal(stored.size, 0);

    sdk.get_settings = () => ({ active: 'N' });
    await settings.open();
    assert.equal(forms.length, 2, 'a confirmed installation must reopen without the form');
    assert.match(panels.at(-1).innerHTML, /Настраивать ничего не нужно/);
    assert.deepEqual(requests, ['GET', 'POST', 'GET', 'POST', 'GET']);
});

test('a lost token after confirmed activation shows a retry without presenting the form again', async () => {
    let tokenAvailable = true;
    const settings = setupSettings(async () => {
        if (!tokenAvailable) {
            throw Object.assign(new Error('Токен недоступен'), { code: 'activation_token_unavailable' });
        }
        return true;
    });
    await settings.open();
    tokenAvailable = false;
    settings.sdk.get_settings = () => ({ active: 'N' });
    await settings.open();
    assert.equal(settings.forms.length, 0);
    assert.match(settings.panels.at(-1).textContent, /Токен недоступен/);
    assert.deepEqual(settings.requests, ['GET', 'GET']);
});

test('the first installation can show the form before amoCRM authorizes the widget', async () => {
    const settings = setupSettings(async () => {
        throw Object.assign(new Error('Токен пока недоступен'), { code: 'activation_token_unavailable' });
    });
    settings.sdk.get_settings = () => ({});
    await settings.open();
    assert.equal(settings.forms.length, 1);
    assert.deepEqual(settings.requests, ['GET']);
});

test('a failed status check on an installed widget keeps the error instead of showing the form', async () => {
    let error = Object.assign(new Error('Не удалось связаться с сервером'), { code: 'network' });
    const settings = setupSettings(async () => {
        if (error) throw error;
        return true;
    });
    settings.sdk.get_settings = () => ({});
    settings.showInstalledControls();
    await settings.open();
    assert.equal(settings.forms.length, 0);
    assert.match(settings.panels.at(-1).textContent, /Не удалось связаться с сервером/);

    error = null;
    await settings.open();
    assert.equal(settings.forms.length, 0);
    assert.match(settings.panels.at(-1).innerHTML, /Настраивать ничего не нужно/);
    assert.deepEqual(settings.requests, ['GET', 'GET']);
});

test('a saved promo is posted even after a positive status and a rejection can be cleared on reopen', async () => {
    const posts = [];
    const settings = setupSettings(async contact => {
        if (!contact) return settings.saveClicks > 0;
        posts.push(contact);
        if (contact.promo_code) {
            throw Object.assign(new Error('Недействительный промокод'), { code: 'invalid_promo_code' });
        }
        return true;
    });
    settings.sdk.get_settings = () => ({ active: 'N' });
    await settings.open();
    const contact = { name: 'Тест', phone: '+79001234567' };
    const rejected = { ...contact, promo_code: 'BAD-1' };
    await assert.rejects(settings.forms[0].submit(rejected), /Недействительный промокод/);
    assert.equal(settings.saveClicks, 1);
    await settings.open();
    assert.equal(settings.forms[1].saved.promo_code, 'BAD-1');
    assert.match(settings.forms[1].saved.error, /Недействительный промокод/);
    await settings.forms[1].submit(contact);
    assert.deepEqual(posts, [rejected, contact]);
    assert.equal(settings.stored.size, 0);
});
