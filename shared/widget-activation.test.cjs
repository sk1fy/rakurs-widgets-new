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
        Event, AbortController, Date,
        setTimeout: clock,
        clearTimeout: cancel,
        document: doc,
        define: (_, factory) => {
            api = factory(jquery);
        },
    });
    function create(settings, request) {
        return api.create({ get_settings: () => settings }, 'product', 'marker', async (body, signal) => {
            calls.push(body ? 'POST' : 'GET');
            return request(body, signal);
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

test('a missing token cannot be interpreted as an unactivated installation', async () => {
    const f = setup();
    const flow = f.create(f.state, () => {
        throw Object.assign(Error('no token'), { code: 'activation_token_unavailable' });
    });
    await assert.rejects(flow.status(), /no token/);
    assert.throws(() => flow.bind({}, f.scope, () => {}), /изменилась/);
    assert.deepEqual(f.calls, ['GET']);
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

test('a form keeps the first authorized scope after a failed POST', async () => {
    const f = setup();
    let episode = 'one';
    const { flow, submit } = await open(f, (body) => {
        if (body) throw Error('timeout');
        return { activated: false, episode };
    });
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

function timed(t, read) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 100000 });
    const f = setup();
    const times = [];
    const flow = f.create(f.state, (body, signal) => {
        assert.equal(body, undefined);
        times.push(Date.now() - 100000);
        return read(times.length, signal);
    });
    async function advance(ms) {
        await new Promise(resolve => setImmediate(resolve));
        t.mock.timers.tick(ms);
        await new Promise(resolve => setImmediate(resolve));
    }
    return { ...f, times, flow, advance };
}

const notReady = { activated: false, episode: 'current' };
test('T02: opening settings adopts the background GET and stops on success at any attempt', async t => {
    for (let success = 1; success <= 4; success++) {
        await t.test('attempt ' + success, async t => {
            const f = timed(t, n => {
                if (n < success) throw Object.assign(Error(), { status: 401 });
                return notReady;
            });
            const background = f.flow.status();
            const opened = f.flow.open(true);
            for (const delay of [500, 1000, 2000]) await f.advance(delay);
            assert.deepEqual(await Promise.all([background, opened]), [false, false]);
            await f.advance(12000);
            assert.deepEqual(f.times, [0, 500, 1500, 3500].slice(0, success));
        });
    }
});

test('T03: a slow token or GET cannot overrun the deadline or bind a late form', async t => {
    const late = Promise.withResolvers();
    let signal;
    const f = timed(t, (_, s) => { signal = s; return late.promise; });
    const opening = assert.rejects(f.flow.open(true));
    await f.advance(11999);
    assert(!signal.aborted);
    await f.advance(1);
    assert(signal.aborted);
    await opening;
    late.resolve(notReady);
    await f.advance(1000);
    assert.throws(() => f.flow.bind({}, f.scope, () => {}));
    assert.deepEqual(f.times, [0]);
});

test('T03: Retry-After uses the longer pause and cannot be bypassed by reopening', async t => {
    const f = timed(t, n => {
        if (n === 1) throw Object.assign(Error(), { status: 429, retryAfter: '2' });
        if (n === 2) throw Object.assign(Error(), { status: 503, retryAfter: new Date(122000).toUTCString() });
        return notReady;
    });
    const opening = assert.rejects(f.flow.open(true), { blockedUntil: 122000 });
    await f.advance(1999);
    assert.deepEqual(f.times, [0]);
    await f.advance(1);
    await opening;
    f.flow.close();
    await assert.rejects(f.flow.open(true), { blockedUntil: 122000 });
    delete f.state.oauth_client_uuid;
    const delayed = assert.rejects(f.flow.open(true), { blockedUntil: 122000 });
    f.state.oauth_client_uuid = 'client';
    await f.advance(500);
    await delayed;
    await f.advance(19500);
    assert.equal(await f.flow.open(true), false);
    assert.deepEqual(f.times, [0, 2000, 22000]);
});

test('T03: close cancels a scheduled attempt and a changed UUID cannot inherit retries', async t => {
    const f = timed(t, () => { throw Object.assign(Error(), { status: 503 }); });
    const closed = assert.rejects(f.flow.open(true));
    await f.advance(200);
    f.flow.close();
    await closed;
    await f.advance(500);
    const changed = assert.rejects(f.flow.open(true));
    f.state.oauth_client_uuid = 'another';
    await f.advance(500);
    await changed;
    assert.deepEqual(f.times, [0, 700]);
});

test('T03: permanent refusals and ambiguous 401 outside installation do not loop', async t => {
    for (const [code, installing] of [['permission_denied', true], ['replay', true],
        ['signature_invalid', true], ['oauth_revoked', true], ['unauthenticated', false]]) {
        const f = setup();
        const flow = f.create(f.state, () => { throw Object.assign(Error(), { status: 401, code }); });
        await assert.rejects(flow.open(installing), { code });
        assert.deepEqual(f.calls, ['GET']);
    }
});

test('onInstall during a pending settings GET enables retries without resetting the count', async t => {
    const pending = Promise.withResolvers();
    const f = timed(t, n => n === 1 ? pending.promise : notReady);
    f.state.active = 'Y';
    const opening = f.flow.open(false);
    await f.advance(250);
    f.flow.installed();
    pending.reject(Object.assign(Error(), { status: 401 }));
    await f.advance(500);
    assert.equal(await opening, false);
    assert.deepEqual(f.times, [0, 750]);
});

test('an SDK whose settings are not populated yet consumes an attempt without dispatching GET', async t => {
    const f = timed(t, () => notReady);
    delete f.state.oauth_client_uuid;
    const opening = f.flow.open(true);
    await f.advance(500);
    f.state.oauth_client_uuid = 'client';
    await f.advance(1000);
    assert.equal(await opening, false);
    assert.deepEqual(f.times, [1500]);
});

test('only a disposable token 400 triggers the limited startup retry, not a Core 400', async t => {
    const f = timed(t, n => {
        if (n === 1) throw Object.assign(Error(), { code: 'activation_token_unavailable', status: 400 });
        throw Object.assign(Error(), { status: 400 });
    });
    const opening = assert.rejects(f.flow.open(true), error => error.status === 400 && !error.code);
    await f.advance(500);
    await opening;
    await f.advance(12000);
    assert.deepEqual(f.times, [0, 500]);
});
