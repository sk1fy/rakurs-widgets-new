const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const contact = { name: 'Тест', phone: '+79990000000' };
function setup(clock = setTimeout, cancel = clearTimeout) {
    const session = new Map();
    let api;
    const state = { active: 'N', oauth_client_uuid: 'client', widget_code: 'runtime_code' };
    const calls = [];
    const marker = { dispatchEvent() {} };
    const button = {
        closest: (selector) => (selector.startsWith('.js-widget-save') ? button : null),
        getAttribute() {},
        click() {
            calls.push('SAVE');
            scope.saved?.();
        },
    };
    const scope = {
        contains: (node) => node === button,
        querySelector: (selector) => (selector.startsWith('input') ? marker : button),
    };
    const doc = {};
    const handlers = new Map();
    function jquery(target) {
        return {
            on(event, callback) {
                handlers.set(event, { target, callback });
            },
            off(event, callback) {
                if (handlers.get(event)?.callback === callback) handlers.delete(event);
            },
        };
    }
    function emit(event, target = button) {
        handlers.get(event)?.callback({ target });
    }
    const win = {
        APP: { constant: (key) => ({ id: key === 'user' ? 11 : 22 }) },
        crypto: { randomUUID: () => 'nonce' },
        sessionStorage: {
            getItem: (k) => session.get(k),
            setItem: (k, v) => session.set(k, v),
            removeItem: (k) => session.delete(k),
        },
    };
    vm.runInNewContext(readFileSync(require.resolve('./widget-activation.js'), 'utf8'), {
        window: win,
        Event,
        setTimeout: clock,
        clearTimeout: cancel,
        document: doc,
        define: (_, factory) => {
            api = factory(jquery);
        },
    });
    function create(settings, request) {
        return api.create({ get_settings: () => settings }, 'product', 'marker', async (body) => {
            calls.push(body ? 'POST' : 'GET');
            return request(body);
        });
    }
    return { create, state, calls, scope, session, marker, win, handlers, emit };
}

async function open(f, request) {
    const flow = f.create(f.state, request);
    assert.equal(await flow.status(), false);
    const host = { isConnected: true };
    const submit = flow.bind(host, f.scope, () => {});
    return { flow, submit, host };
}

test('a double click cannot save until Core confirms, even across SDK replacement', async () => {
    const f = setup();
    const gate = Promise.withResolvers();
    const { submit } = await open(f, (body) => {
        if (!body) return { activated: false, episode: 'one' };
        assert.equal(body.episode, 'one');
        return gate.promise;
    });
    f.scope.saved = () => {
        const next = f.create({ ...f.state, active: 'Y', marker: f.marker.value }, () => assert.fail());
        next.background();
    };
    const attempts = Promise.all([submit(contact), submit(contact)]);
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(f.calls, ['GET', 'GET', 'POST']);
    gate.resolve({ activated: true });
    assert.deepEqual(await attempts, [true, true]);
    assert.deepEqual(f.calls, ['GET', 'GET', 'POST', 'SAVE']);
    assert.equal(f.session.size, 0);
    assert.equal(f.marker.value, 'nonce');
});

test('missing SDK token shows form but never saves before server confirmation', async () => {
    const f = setup();
    let token = false;
    const { submit } = await open(f, (body) => {
        if (!token) throw Object.assign(Error('no token'), { code: 'activation_token_unavailable' });
        return { activated: !!body, episode: 'one' };
    });
    await assert.rejects(submit(contact), /пока не выдала доступ/);
    assert.deepEqual(f.calls, ['GET', 'GET']);
    token = true;
    f.scope.saved = () => Object.assign(f.state, { active: 'Y', marker: f.marker.value });
    await submit(contact);
    assert.deepEqual(f.calls, ['GET', 'GET', 'GET', 'POST', 'SAVE']);
});

test('a failed POST, malformed response or changed episode never triggers Save', async () => {
    for (const issue of ['failure', 'malformed', 'changed']) {
        const f = setup();
        let episode = 'one';
        const { flow, submit } = await open(f, async (body) => {
            if (!body) return { activated: false, episode };
            if (issue === 'failure') throw Error('network');
            return { activated: 'false' };
        });
        if (issue === 'changed') {
            episode = 'two';
            await flow.status();
        }
        await assert.rejects(submit(contact));
        assert(!f.calls.includes('SAVE'));
        if (issue === 'changed') assert(!f.calls.includes('POST'));
    }
});

test('ignored native Save never shows success, retry does not duplicate the POST', async () => {
    const timers = new Map();
    const f = setup(
        (fn, ms) => {
            timers.set(ms, fn);
            return ms;
        },
        (id) => timers.delete(id),
    );
    let activated = false;
    const { submit } = await open(f, (body) => {
        if (body) activated = true;
        return { activated, episode: 'one' };
    });
    const task = submit(contact);
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual([...timers.keys()], [15000, 250]);
    timers.get(15000)();
    await assert.rejects(task, /15 секунд/);
    assert.equal(timers.size, 0);
    assert.equal(f.handlers.size, 0);
    f.scope.saved = () => Object.assign(f.state, { active: 'Y', marker: f.marker.value });
    assert.equal(await submit(contact), true);
    assert.deepEqual(f.calls, ['GET', 'GET', 'POST', 'SAVE', 'GET', 'SAVE']);
});

test('another installation cannot submit an earlier draft', async () => {
    const f = setup();
    Object.assign(f.state, { active: 'Y', marker: 'old' });
    f.session.set(
        'rkrs.activation.product.22.client.11',
        JSON.stringify({
            expires: Date.now() + 1000,
            contact,
            id: 'old',
            afterSave: true,
            episode: 'old-episode',
        }),
    );
    const { flow } = await open(f, () => ({ activated: false, episode: 'new-episode' }));
    assert(!flow.initial().phone);
    assert.equal(f.session.size, 0);
    assert(!f.calls.includes('POST'));
});

test('a form opened without a token keeps the first authorized scope after a failed POST', async () => {
    const f = setup();
    delete f.state.oauth_client_uuid;
    let episode;
    const { flow, submit } = await open(f, (body) => {
        if (!episode) throw Object.assign(Error(), { code: 'activation_token_unavailable' });
        if (body) throw Error('timeout');
        return { activated: false, episode };
    });
    f.state.oauth_client_uuid = 'client';
    episode = 'one';
    await assert.rejects(submit(contact), /timeout/);
    episode = 'two';
    await flow.status();
    await assert.rejects(submit(contact), /изменилась/);
    assert.deepEqual(f.calls, ['GET', 'GET', 'POST', 'GET', 'GET']);
});

test('installed accelerates verification only for Y and the matching marker', async () => {
    const f = setup();
    const { submit } = await open(f, (body) => ({ activated: !!body, episode: 'one' }));
    let finished = false;
    const result = submit(contact).then(() => {
        finished = true;
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert(f.handlers.has('widget:runtime_code:installed'));
    f.state.active = 'Y';
    f.state.marker = 'stale';
    f.emit('widget:runtime_code:installed');
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(finished, false);
    f.state.marker = f.marker.value;
    f.emit('widget:runtime_code:installed');
    await new Promise((resolve) => setImmediate(resolve));
    assert(finished);
    await result;
    assert.equal(f.handlers.size, 0);
});

test('synchronous error only from this Save, then retry with GET and no duplicate POST', async () => {
    const f = setup();
    let activated = false;
    const { submit } = await open(f, (body) => {
        if (body) activated = true;
        return { activated, episode: 'one' };
    });
    f.scope.saved = () => f.emit('button:save:error');
    await assert.rejects(submit(contact), /не сохранила/);
    assert.equal(f.handlers.size, 0);
    f.scope.saved = () => {
        f.emit('button:save:error', { closest: () => ({}) });
        Object.assign(f.state, { active: 'Y', marker: f.marker.value });
    };
    await submit(contact);
    assert.deepEqual(f.calls, ['GET', 'GET', 'POST', 'SAVE', 'GET', 'SAVE']);
    assert.equal(f.handlers.size, 0);
});

test('disposing the modal cancels the wait and removes both handlers', async () => {
    const f = setup();
    const { flow, submit, host } = await open(f, (body) => ({ activated: !!body, episode: 'one' }));
    const result = submit(contact);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(f.handlers.size, 2);
    flow.dispose(host);
    await assert.rejects(result, /заново/);
    assert.equal(f.handlers.size, 0);
});

test('late error on reused button cannot abort retry, stale Y cannot bypass a timeout on remount', async () => {
    const timers = new Map();
    const f = setup(
        (fn, ms) => {
            timers.set(ms, fn);
            return ms;
        },
        (ms) => timers.delete(ms),
    );
    let n = 0,
        activated = false;
    f.win.crypto.randomUUID = () => String(++n);
    const request = (body) => {
        if (body) activated = true;
        return { activated, episode: 'one' };
    };
    const { submit } = await open(f, request);
    const first = submit(contact);
    await new Promise((resolve) => setImmediate(resolve));
    f.state.active = 'Y';
    f.state.marker = 'stale';
    timers.get(15000)();
    await assert.rejects(first, /15 секунд/);
    const next = f.create(f.state, request);
    assert.equal(await next.status(), false);
    f.scope.saved = () => {
        f.emit('button:save:error');
        f.state.marker = f.marker.value;
        f.emit('widget:runtime_code:installed');
    };
    assert.equal(await submit(contact), true);
    assert.equal(f.state.marker, '2');
    assert.equal(await next.status(), true);
    assert.equal(f.calls.filter((x) => x === 'POST').length, 1);
    assert.equal(f.handlers.size, 0);
});
