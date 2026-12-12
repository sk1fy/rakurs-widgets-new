const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');

test('activation sends the entered contact name and phone to Core', async () => {
    const uuid = '292d5a53-6f1c-43ef-9ee7-76c57c831faa';
    const widget = { get_settings: () => ({ oauth_client_uuid: uuid }) };
    let platform;
    const requests = [];
    const source = readFileSync(require.resolve('../widget/lib/platform.js'), 'utf8');
    vm.runInNewContext(source, {
        AbortSignal,
        define: (_, factory) => { platform = factory({ coreOrigin: 'https://core.test' }, require('../../shared/activation-promo.js')); },
        async fetch(url, options) {
            requests.push({ url, options });
            if (url === '/ajax/v2/integrations/' + uuid + '/disposable_token') {
                return Response.json({ token: 'disposable-token' });
            }
            assert.equal(url, 'https://core.test/api/v1/widget/activation');
            return Response.json({ activated: true });
        }
    });
    const contact = { name: 'Анна', phone: '+79990000000' };
    assert.equal(await platform.activation(widget, contact), true);
    assert.equal(requests.length, 2);
    const { options } = requests[1];
    assert.equal(options.method, 'POST');
    assert.equal(options.headers['X-Auth-Token'], 'disposable-token');
    assert.deepEqual(JSON.parse(options.body), { ...contact, consent_version: 'contact-v1' });
});
