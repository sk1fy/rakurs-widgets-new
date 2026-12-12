const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const integration = '292d5a53-6f1c-43ef-9ee7-76c57c831faa';

function fixture({ activated = false, pendingPhone, pendingPromo, access, activationResponse } = {}) {
    const calls = [];
    const session = new Map();
    const widget = { get_settings: () => ({
        oauth_client_uuid: integration, active: 'Y', system_contact: pendingPhone && JSON.stringify({ name: 'Анна', phone: pendingPhone, promo_code: pendingPromo })
    }) };
    if (pendingPhone) session.set('rkrs_advanced_fields.42.' + integration + '.12', widget.get_settings().system_contact);
    const env = {
        AbortSignal, clearTimeout, setTimeout,
        window: { APP: { constant: key => ({ id: key === 'user' ? 12 : 42 }) } },
        sessionStorage: { getItem: key => session.get(key), removeItem: key => session.delete(key) },
        async fetch(url, options) {
            calls.push({ url, options });
            if (url === '/ajax/v2/integrations/' + integration + '/disposable_token') {
                return Response.json({ token: 'one-time-' + calls.length });
            }
            if (url === 'https://core.rkrs.ru/api/v1/widget/activation') {
                if (options.method === 'POST') activated = true;
                return Response.json(activationResponse || { activated });
            }
            if (url === 'https://core.rkrs.ru/api/v1/widget/platform-access-proof') return Response.json({ proof: 'test-proof' });
            if (url === 'https://platform.test/v1/access/42/rkrs_dynamic_fields') {
                return access ? Response.json(access) : new Response(null, { status: 503 });
            }
            throw new Error('Unexpected request ' + url);
        }
    };
    function moduleAt(file, ...dependencies) {
        let result;
        vm.runInNewContext(readFileSync(path.join(__dirname, '../widget/lib', file), 'utf8'), {
            ...env, define: (_, factory) => { result = factory(...dependencies); }
        });
        return result;
    }
    const promo = require('../../shared/activation-promo.js');
    const platform = moduleAt('platform.js', { origin: 'https://platform.test' }, promo);
    const saved = moduleAt('../../../shared/saved-activation.js', promo);
    const activation = moduleAt('activation.js', {}, platform, promo, saved);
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

test('confirmed native save activates once, then uses a fresh JWT for proof and the proof for product access', async () => {
    const f = fixture({ pendingPhone: '+79990000000', access: { active: true, valid_until: '2027-02-01T00:00:00Z' } });
    const result = await f.check();
    assert.equal(result.status, 'active');
    assert.equal(result.paidTo, '2027-02-01T00:00:00Z');
    assert.equal(result.activated, true);
    const requests = f.calls.filter(call => call.url.startsWith('https://core.rkrs.ru'));
    assert.equal(requests.length, 3);
    assert.equal(new Set(requests.map(call => call.options.headers['X-Auth-Token'])).size, 3);
    assert.deepEqual(JSON.parse(requests[1].options.body), { name: 'Анна', phone: '+79990000000', consent_version: 'contact-v1' });
    assert.equal(f.calls.at(-1).options.headers.Authorization, 'Bearer test-proof');
    assert.equal(f.session.size, 0);
    await f.check();
    assert.equal(f.calls.filter(call => call.url.endsWith('/activation') && call.options.method === 'POST').length, 1);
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

test('a saved promo still needs a POST when another request has already activated the account', async () => {
    const f = fixture({ activated: true, pendingPhone: '+79990000000', pendingPromo: 'my-code', access: { active: true } });
    assert.equal((await f.check()).status, 'active');
    const post = f.calls.find(call => call.url.endsWith('/activation') && call.options.method === 'POST');
    assert.deepEqual(JSON.parse(post.options.body), {
        name: 'Анна', phone: '+79990000000', consent_version: 'contact-v1', promo_code: 'MY-CODE'
    });
    assert.equal(f.session.size, 0);
});
