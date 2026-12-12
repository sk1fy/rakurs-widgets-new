const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { JSDOM } = require('../rkrs_activity_panel/widget-app/node_modules/jsdom');
const promo = require('./activation-promo.js');

const tick = () => new Promise(resolve => setImmediate(resolve));
const origin = 'https://core.rkrs.ru';
const uuid = '292d5a53-6f1c-43ef-9ee7-76c57c831faa';
const phone = '+79990000000';
const name = 'Анна';

test('promotion format is checked before uppercasing and never silently truncated', () => {
    assert.deepEqual(promo.fields('  '), {});
    assert.deepEqual(promo.fields(' a-9 '), { promo_code: 'A-9' });
    assert.deepEqual(promo.fields('z'.repeat(20)), { promo_code: 'Z'.repeat(20) });
    for (const code of ['a', 'ab', 'a'.repeat(21), 'промо', 'ßss', 'a 1', 'a_1']) {
        assert.throws(() => promo.fields(code), { code: 'invalid_promo_code' });
    }
});

function fixture(t, product) {
    const dom = new JSDOM('<section><input name="system_contact"><button class="js-widget-save"></button></section>',
        { url: 'https://account.amocrm.ru' });
    const { window } = dom;
    const root = window.document.querySelector('section');
    const find = selector => root.querySelector(selector);
    window.APP = { constant: key => ({ id: key === 'user' ? 12 : 42 }) };
    const settings = { active: 'Y', oauth_client_uuid: uuid };
    const widget = { get_settings: () => settings, params: { path: '/widget' } };
    const posts = [];
    let activated = false, form, tokens = 0;
    t.after(() => { form?.destroy(); window.close(); });
    const context = {
        window, document: window.document, sessionStorage: window.sessionStorage, Event: window.Event, Option: window.Option,
        URL, AbortSignal, AbortController, setTimeout, clearTimeout,
        async fetch(url, options) {
            if (url === '/ajax/v2/integrations/' + uuid + '/disposable_token') return Response.json({ token: 'proof-' + ++tokens });
            if (url === origin + '/api/v1/widget/platform-access-proof') return Response.json({ proof: 'test' });
            if (url === origin + '/v1/access/42/rkrs_dynamic_fields') return Response.json({ active: true });
            assert.equal(url, origin + '/api/v1/widget/activation');
            assert.equal(options.headers['X-Auth-Token'], 'proof-' + tokens);
            if (options.method === 'GET') {
                assert.equal(options.body, undefined);
                return Response.json({ activated, profile: { name } });
            }
            assert.equal(options.method, 'POST');
            const body = JSON.parse(options.body);
            posts.push(body);
            if (body.promo_code === 'BAD-1') {
                return Response.json({ error: { code: 'invalid_promo_code', message: 'internal detail' } }, { status: 422 });
            }
            activated = true;
            return Response.json({ activated });
        }
    };
    const lib = path.resolve(__dirname, '..', product, 'widget/lib');
    const modules = new Map([['deployment.js', { coreOrigin: origin, origin }]]);
    function load(file) {
        if (!modules.has(file)) {
            const source = ['activation-promo.js', 'saved-activation.js'].includes(file)
                ? path.join(__dirname, file) : path.join(lib, file);
            function define(deps, factory) {
                modules.set(file, factory(...deps.map(dep => load(path.join(path.dirname(file), dep)))));
            }
            define.amd = {};
            vm.runInNewContext(readFileSync(source, 'utf8'), { ...context, define }, { filename: source });
        }
        return modules.get(file);
    }

    const dynamic = product === 'rkrs_dynamic_fields';
    const native = dynamic || product === 'integration-packages/system-check';
    let accessStatus;
    async function mount() {
        if (dynamic) {
            const activation = load('activation.js');
            form = activation.mount(widget, root);
            const controller = load('app/access.js')(widget, result => {
                controller.stop();
                accessStatus = result.status;
                if (result.promoError) form.showPromoError(result.promoError);
            });
            controller.start();
        } else if (native) {
            form = load('installation-activation.js').mount(widget, root);
        } else if (product === 'rkrs_activity_panel') {
            form = load('installation-activation.js').mount(widget, root, origin);
        } else {
            const activate = product === 'rkrs_compact_fields'
                ? contact => load('app/access.js').activation(context.fetch, uuid, contact)
                : contact => load('platform.js').activation(widget, contact);
            load('shared/rkrs_activation_form.js').mount(root, activate, () => {});
        }
        await tick();
    }
    let saved = false;
    find('.js-widget-save').onclick = () => {
        assert.equal(form.allowSave(), true);
        settings.system_contact = find('[name=system_contact]').value;
        saved = true;
    };
    async function submit() {
        const button = find('[data-rkrs=submit],.rkrs-af__btn,.rkrs-system-af__btn,button[type=submit]');
        assert.equal(button.disabled, false);
        button.click();
        if (saved) {
            // amoCRM closes the native settings dialog during Save.
            form.destroy();
            saved = false;
            await mount();
        }
        await tick();
    }
    function type(selector, text) {
        const input = find(selector);
        input.value = text;
        input.dispatchEvent(new window.Event('input', { bubbles: true }));
    }
    return {
        root, posts, mount, submit, type, find, settings, session: window.sessionStorage,
        get accessStatus() { return accessStatus; },
        async reopen() {
            form.destroy();
            await mount();
        },
    };
}

for (const product of ['rkrs_client_avatar', 'rkrs_compact_fields', 'rkrs_activity_panel',
    'rkrs_dynamic_fields', 'integration-packages/system-check']) {
    const hasName = !['rkrs_activity_panel', 'integration-packages/system-check'].includes(product);
    const contact = { phone, consent_version: 'contact-v1', ...(hasName ? { name } : {}) };
    for (const retry of ['', 'new-9']) {
        test(product + ' accepts ' + (retry || 'a blank code') + ' after rejection without losing the contact', async t => {
            const f = fixture(t, product);
            await f.mount();
            const selector = '[data-rkrs=promo_code]';
            const field = f.find(selector);
            assert.equal(field.required, false);
            assert.match(field.closest('label').textContent, /впервые.*передадим партнёру ваше имя и телефон/);
            if (hasName) f.type('[data-rkrs=name]', name);
            f.type('[type=tel]', phone);
            if (product === 'rkrs_activity_panel') f.find('[type=checkbox]').checked = true;
            f.type(selector, 'Я!');
            await f.submit();
            assert.match(f.root.textContent, /от 3 до 20/);
            assert.equal(f.posts.length, 0);
            assert.equal(f.settings.system_contact, undefined);
            f.type(selector, ' bad-1 ');
            await f.submit();
            assert.deepEqual(f.posts, [{ ...contact, promo_code: 'BAD-1' }]);
            assert.match(f.root.textContent, /Промокод недействителен.*очистите поле/);
            assert.doesNotMatch(f.root.textContent, /internal detail/);
            assert.equal(f.find(selector).value.trim().toUpperCase(), 'BAD-1');
            assert.equal(f.find(selector).disabled, false);
            if (f.settings.system_contact) {
                await f.reopen();
                assert.match(f.root.textContent, /Промокод недействителен/);
                assert.equal(f.posts.length, 1, 'a rejected promo should never retry automatically');
            }
            f.type(selector, retry);
            await f.submit();
            assert.deepEqual(f.posts, [{ ...contact, promo_code: 'BAD-1' },
                retry ? { ...contact, promo_code: 'NEW-9' } : contact]);
            assert.equal(f.session.length, 0);
            if (product === 'rkrs_dynamic_fields') assert.equal(f.accessStatus, 'active');
        });
    }
}
