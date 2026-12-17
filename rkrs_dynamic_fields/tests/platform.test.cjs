const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const integration = '292d5a53-6f1c-43ef-9ee7-76c57c831faa';

function fixture({ activated = false, pendingPhone, access, activationResponse } = {}) {
    const calls = [];
    const session = new Map();
    const widget = { get_settings: () => ({
        oauth_client_uuid: integration, active: 'Y', system_contact: pendingPhone && 'test-marker'
    }) };
    if (pendingPhone) session.set('rkrs.activation.rkrs_dynamic_fields.42.' + integration + '.12', JSON.stringify({
        id: 'test-marker', expires: Date.now() + 10000, afterSave: true, contact: { name: 'Анна', phone: pendingPhone }
    }));
    const env = {
        AbortSignal, AbortController, clearTimeout, setTimeout,
        window: { APP: { constant: key => ({ id: key === 'user' ? 12 : 42 }) } },
        sessionStorage: { getItem: key => session.get(key), removeItem: key => session.delete(key) },
        async fetch(url, options) {
            calls.push({ url, options });
            if (url === '/ajax/v2/integrations/' + integration + '/disposable_token') {
                return Response.json({ token: 'one-time-' + calls.length });
            }
            if (url === 'https://core.rkrs.ru/api/v1/widget/activation') {
                if (options.method === 'POST') activated = true;
                return Response.json(activationResponse || { activated, episode:'one' });
            }
            if (url === 'https://core.rkrs.ru/api/v1/widget/platform-access-proof') return Response.json({ proof: 'test-proof' });
            if (url === 'https://platform.test/v1/access/42/rkrs_dynamic_fields') {
                return access ? Response.json(access) : new Response(null, { status: 503 });
            }
            throw new Error('Unexpected request ' + url);
        }
    };
    env.window.sessionStorage = env.sessionStorage;
    function moduleAt(file, ...dependencies) {
        let result;
        vm.runInNewContext(readFileSync(path.join(__dirname, '../widget/lib', file), 'utf8'), {
            ...env, define: (_, factory) => { result = factory(...dependencies); }
        });
        return result;
    }
    const platform = moduleAt('platform.js', { origin: 'https://platform.test' });
    const activation = moduleAt('activation.js', {}, platform, moduleAt('../../../shared/widget-activation.js'));
    const createAccess = moduleAt('app/access.js', activation, platform);
    return {
        calls, session,
        check: () => new Promise(resolve => {
            const controller = createAccess(widget, result => { controller.stop(); resolve(result); });
            controller.start();
        })
    };
}

test('registered installation waits for phone before requesting paid access', async () => {
    const f = fixture();
    assert.equal((await f.check()).status, 'unactivated');
    assert.equal(f.calls.length, 2);
});

test('an old contact draft cannot activate another installation, even with the same marker', async () => {
    const f = fixture({ pendingPhone: '+79990000000' });
    assert.equal((await f.check()).status, 'unactivated');
    assert.equal(f.session.size, 0);
    assert.equal(f.calls.length, 2);
});

test('confirmed contact uses a fresh JWT for proof and the proof for product access', async () => {
    const f = fixture({ activated:true, access: { active: true, valid_until: '2027-02-01T00:00:00Z' } });
    const result = await f.check();
    assert.equal(result.status, 'active');
    assert.equal(result.paidTo, '2027-02-01T00:00:00Z');
    assert.equal(result.activated, true);
    const requests = f.calls.filter(call => call.url.startsWith('https://core.rkrs.ru'));
    assert.equal(requests.length, 2);
    assert.equal(new Set(requests.map(call => call.options.headers['X-Auth-Token'])).size, 2);
    assert.equal(f.calls.at(-1).options.headers.Authorization, 'Bearer test-proof');
    await f.check();
    assert.equal(f.calls.filter(call => call.url.endsWith('/activation') && call.options.method === 'POST').length, 0);
});

test('expired entitlement and unavailable license both leave paid features closed', async () => {
    const expired = await fixture({ activated: true, access: { active: false, valid_until: null } }).check();
    const unavailable = await fixture({ activated: true }).check();
    assert.equal(expired.status, 'expired');
    assert.equal(unavailable.status, 'error');
    assert.equal(unavailable.activated, true);
});

test('invalid activation status stays an error without inviting a second activation', async () => {
    const f = fixture({ activationResponse: { activated: 'false' } });
    assert.equal((await f.check()).status, 'error');
    assert.equal(f.calls.length, 2);
});

test('installation controls stay native until amoCRM offers to save the contact, even before active=Y', () => {
    let mutation;
    let activation;
    class Observer {
        constructor(callback) { mutation = callback; }
        observe() {}
        disconnect() { mutation = null; }
    }
    vm.runInNewContext(readFileSync(path.join(__dirname, '../../shared/widget-activation.js'), 'utf8'), {
        MutationObserver: Observer, getComputedStyle: node => node.style,
        define: (_, factory) => { activation = factory({}, {}); }
    });
    let installing = true;
    const classes = new Set();
    const scope = {
        classList: { add: name => classes.add(name), remove: name => classes.delete(name) },
        querySelector: selector => selector === 'input[name="system_contact"]',
        querySelectorAll(selector) {
            if (selector === '.js-widget-install') return [{ style: { display: installing ? 'block' : 'none' } }];
            return [{ style: { display: selector.startsWith('.js-widget-save') ? 'block' : 'none' } }];
        }
    };
    let mounts = 0;
    const stop = activation.watchSettings({ get_settings: () => ({ active: 'N' }) },
        { closest: () => scope }, host => { assert.equal(host, scope); mounts++; });
    assert.equal(mounts, 0);
    assert.equal(classes.size, 0);
    installing = false;
    mutation();
    assert.equal(mounts, 1);
    assert.equal(mutation, null);
    assert.ok(classes.has('rkrs-activated-settings'));
    stop();
    assert.equal(classes.size, 0);
});

test('activation transport forwards cancellation, readiness errors and Retry-After without extra requests', async () => {
    const controller = new AbortController();
    const widget = { get_settings: () => ({ oauth_client_uuid: integration }) };
    const calls = [];
    const path = '/api/v1/widget/activation';
    let platform;
    vm.runInNewContext(readFileSync(require.resolve('../widget/lib/platform.js'), 'utf8'), {
        AbortSignal,
        define: (_, factory) => { platform = factory({}); },
        async fetch(url, options) {
            calls.push(url);
            assert.equal(options.signal, controller.signal);
            if (url.endsWith('/disposable_token')) {
                if (calls.length === 1) return new Response(null, { status: 401 });
                if (calls.length === 4) controller.abort();
                return Response.json({ token: 'fresh' });
            }
            return Response.json({ error: { code: 'busy' } }, { status: 503, headers: { 'Retry-After': '3' } });
        }
    });
    const read = () => platform.core(widget, path, 'GET', undefined, controller.signal);
    await assert.rejects(read(), { code: 'activation_token_unavailable', status: 401 });
    await assert.rejects(read(), { code: 'busy', status: 503, retryAfter: '3' });
    await assert.rejects(read(), { name: 'AbortError' });
    const sdkPath = '/ajax/v2/integrations/' + integration + '/disposable_token';
    assert.deepEqual(calls, [sdkPath, sdkPath, 'https://core.rkrs.ru' + path, sdkPath]);
});
