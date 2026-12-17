const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');

const uuid = '292d5a53-6f1c-43ef-9ee7-76c57c831faa';
const widget = { get_settings: () => ({ oauth_client_uuid: uuid }) };
const sdkPath = '/ajax/v2/integrations/' + uuid + '/disposable_token';

function loadPlatform(fetch) {
    let platform;
    const source = readFileSync(require.resolve('../widget/lib/platform.js'), 'utf8');
    vm.runInNewContext(source, {
        AbortSignal, fetch,
        define: (_, factory) => { platform = factory({ coreOrigin: 'https://core.test' }); }
    });
    return platform;
}

test('activation sends the entered contact name and phone to Core', async () => {
    const requests = [];
    const platform = loadPlatform(async (url, options) => {
        requests.push({ url, options });
        if (url === sdkPath) return Response.json({ token: 'disposable-token' });
        assert.equal(url, 'https://core.test/api/v1/widget/activation');
        return Response.json({ activated: true });
    });
    const contact = { name: 'Анна', phone: '+79990000000' };
    assert.equal(await platform.activation(widget, contact), true);
    assert.equal(requests.length, 2);
    const { options } = requests[1];
    assert.equal(options.method, 'POST');
    assert.equal(options.headers['X-Auth-Token'], 'disposable-token');
    assert.deepEqual(JSON.parse(options.body), { ...contact, consent_version: 'contact-v1' });
});

test('one activation attempt preserves Core retry metadata and respects cancellation after token issuance', async () => {
    const controller = new AbortController();
    const urls = [];
    let cancel = false;
    const platform = loadPlatform(async (url, options) => {
        urls.push(url);
        assert.equal(options.signal, controller.signal);
        if (url === sdkPath) {
            if (cancel) controller.abort();
            return Response.json({ token: 'once' });
        }
        return Response.json({ error: { code: 'rate_limited' } }, { status: 429, headers: { 'Retry-After': '5' } });
    });
    const read = () => platform.activation(widget, undefined, true, controller.signal);
    await assert.rejects(read(), { status: 429, retryAfter: '5', code: 'rate_limited' });
    cancel = true;
    await assert.rejects(read(), { name: 'AbortError' });
    assert.deepEqual(urls, [sdkPath, 'https://core.test/api/v1/widget/activation', sdkPath]);
});

test('background access shares the activation check and treats an early 401 as unconfirmed', async () => {
    const urls = [];
    const platform = loadPlatform(async url => {
        urls.push(url);
        return url === sdkPath ? Response.json({ token: 'once' }) : new Response(null, { status: 204 });
    });
    assert.equal(await platform.access(widget, async () => true), 'active');
    assert.equal(await platform.access(widget, async () => {
        throw Object.assign(Error('unauthenticated'), { status: 401 });
    }), 'offline');
    const connection = 'https://core.test/api/v1/widget/connection';
    assert.deepEqual(urls, [sdkPath, connection, sdkPath, connection]);
});
