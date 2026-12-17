const { chromium } = require(process.cwd() + '/rkrs_activity_panel/web-panel/node_modules/playwright');
const fs = require('fs'),
    assert = require('node:assert/strict'),
    cp = require('child_process');
// Run after packaging all three widgets. Pass the path to a local browser build of jQuery.
const jq = fs.readFileSync(process.argv[2], 'utf8');
// Set WIDGET_ZIP_ROOT for exported <code>/widget.zip test packages.
const { WIDGET_ZIP_ROOT, WIDGET_CORE_ORIGIN = 'https://core.rkrs.ru', WIDGET_INTEGRATION_SUFFIX = '' } = process.env;
const retryTests = ['late', 'lateUUID', 'lateToken400', 'token400', 'early401', 'unavailable', 'preflight'];
(async () => {
    const browser = await chromium.launch();
    try {
        for (const code of ['rkrs_client_avatar', 'rkrs_compact_fields', 'rkrs_dynamic_fields']) {
            const zip = WIDGET_ZIP_ROOT ? WIDGET_ZIP_ROOT + '/' + code + '/widget.zip' : code + '/dist/widget.zip',
                read = (k) => cp.execFileSync('unzip', ['-p', zip, k], { encoding: 'utf8' });
            const modules = Object.fromEntries(
                cp
                    .execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' })
                    .trim()
                    .split('\n')
                    .filter((k) => k.endsWith('.js'))
                    .map((k) => [k, read(k)]),
            );
            assert.equal(
                modules['lib/widget-activation.js'],
                fs.readFileSync('shared/widget-activation.js', 'utf8'),
            );
            const manifest = JSON.parse(read('manifest.json')),
                style = read('style.css');
            for (const test of [
                'token',
                'saveError',
                'installed',
                'timeout',
                ...retryTests,
                'core400',
                'duplicate',
                'adopt',
                'close',
                'revoked',
                'revokedEmployee',
                'error',
                'active',
                'reinstall',
                'denied',
                ...(code.endsWith('dynamic_fields') ? ['expired', 'licenseFail'] : []),
            ]) {
                const page = await browser.newPage();
                const context = code + ' · ' + test;
                if (test === 'timeout' || retryTests.includes(test) || test === 'core400' || test === 'close') {
                    await page.clock.install();
                    await page.clock.pauseAt(new Date(Date.now() + 1000));
                }
                const errors = [];
                page.on('pageerror', (e) => errors.push(e.message));
                await page.route('**/*', (r) =>
                    r.request().url() === 'https://preview.invalid/'
                        ? r.fulfill({ contentType: 'text/html', body: '<html></html>' })
                        : r.abort(),
                );
                await page.goto('https://preview.invalid/');
                await page.setContent(
                    '<div class="widget-settings" id="body"><div class="widget_settings_block__descr">Описание</div><div class="widget_settings_block__fields">' +
                        Object.keys(manifest.settings)
                            .map(
                                (k) =>
                                    '<div class="widget_settings_block__item_field"><input name="' +
                                    k +
                                    '"></div>',
                            )
                            .join('') +
                        '</div><button id="save" class="js-widget-save js-widget-install">Установить</button><button hidden class="js-widget-disable">Отключить</button></div>',
                );
                await page.addStyleTag({ content: style });
                await page.evaluate(
                    ({ modules, manifest, code, test, jq }) => {
                        (0, eval)(jq);
                        window.APP = window.AMOCRM = {
                            constant: (k) =>
                                ({ account: { id: 135 }, user: { id: 17 }, user_rights: { is_admin: test !== 'revokedEmployee' } })[
                                    k
                                ],
                            getBaseEntity: () => '',
                        };
                        const mock = {
                            jquery: window.jQuery,
                            module: { uri: 'https://preview.invalid/script.js' },
                        };
                        function load(id) {
                            if (id in mock) return mock[id];
                            let answer;
                            function define(deps, fn) {
                                answer = fn(
                                    ...deps.map((d) => {
                                        d = d.split('?')[0];
                                        return load(
                                            d.startsWith('.')
                                                ? new URL(d, 'https://preview.invalid/' + id).pathname.slice(
                                                      1,
                                                  )
                                                : d,
                                        );
                                    }),
                                );
                            }
                            define.amd = {};
                            new Function('define', modules[id])(define);
                            return (mock[id] = answer);
                        }
                        const s = {
                            active: 'N',
                            widget_code: code,
                            oauth_client_uuid: '00000000-0000-4000-8000-000000000001',
                        };
                        const widget = (window.widget = {
                            params: { path: 'https://preview.invalid/' },
                            get_settings: () => s,
                            get_version: () => manifest.widget.version,
                            system: () => ({ area: 'settings' }),
                        });
                        const uuid = s.oauth_client_uuid;
                        if (test === 'lateUUID') delete s.oauth_client_uuid;
                        window.calls = [];
                        window.tokens = 0;
                        window.activationTokens = [];
                        window.coreOrigins = [];
                        window.formMounts = 0;
                        new MutationObserver((records) => {
                            for (const record of records) {
                                for (const node of record.addedNodes) {
                                    if (node.matches?.('.rkrs-af__btn') || node.querySelector?.('.rkrs-af__btn')) {
                                        window.formMounts++;
                                    }
                                }
                            }
                        }).observe(document.body, { childList: true, subtree: true });
                        let activated = ['active', 'expired', 'licenseFail', 'reinstall'].includes(test);
                        let episode = 'scope';
                        window.reinstall = () => {
                            widget.callbacks.settings(null);
                            activated = false;
                            episode = 'second';
                            widget.callbacks.settings(document.querySelector('#body'));
                        };
                        window.fetch = async (url, opts = {}) => {
                            if (url.includes('/inbox/list'))
                                return Response.json({
                                    _embedded: { talks: [{ id: 7, contact: { name: 'Анна Тест' } }] },
                                });
                            if (url.includes('disposable_token')) {
                                window.tokens++;
                                if ((test === 'lateToken400' && window.tokens < 3) ||
                                    (test === 'token400' && !window.recovered)) {
                                    return new Response(null, { status: 400 });
                                }
                                return test === 'late' && window.tokens < 3
                                    ? new Response(null, { status: 401 })
                                    : Response.json({ token: 'fixture-' + window.tokens });
                            }
                            if (url.endsWith('/connection')) return new Response(null, { status: 204 });
                            if (url.endsWith('/activation')) {
                                calls.push(opts.method);
                                window.coreOrigins.push(new URL(url).origin);
                                window.activationTokens.push(opts.headers['X-Auth-Token']);
                                if (test === 'core400') return new Response(null, { status: 400 });
                                if (test === 'denied') {
                                    return Response.json({ error: { code: 'permission_denied' } }, { status: 403 });
                                }
                                if (test === 'revoked' || test === 'revokedEmployee') {
                                    return Response.json({ error: { code: 'oauth_revoked' } }, { status: 401 });
                                }
                                if (['adopt', 'duplicate', 'close'].includes(test)) {
                                    window.checkSignal = opts.signal;
                                    await new Promise((resolve) => { window.finishCheck = resolve; });
                                }
                                if (test === 'preflight' && !window.recovered) throw new TypeError('Failed to fetch');
                                if ((test === 'unavailable' && !window.recovered) ||
                                    (test === 'early401' && calls.length < 4)) {
                                    return new Response(null, { status: 401 });
                                }
                                if (opts.method === 'POST') {
                                    if (JSON.parse(opts.body).promo_code !== (test === 'installed' && code === 'rkrs_dynamic_fields' ? 'DEMO-10' : undefined))
                                        throw Error('unexpected promo');
                                    if (JSON.parse(opts.body).episode !== 'scope')
                                        throw Error('scope missing');
                                    if (test === 'error') return new Response(null, { status: 503 });
                                    activated = true;
                                }
                                return Response.json({ activated, episode });
                            }
                            if (url.endsWith('platform-access-proof')) {
                                calls.push('proof');
                                return Response.json({ proof: 'test' });
                            }
                            if (url.includes('/v1/access/'))
                                return test === 'licenseFail'
                                    ? new Response(null, { status: 503 })
                                    : Response.json({
                                          active: test !== 'expired',
                                          valid_until:
                                              test === 'expired'
                                                  ? '2026-12-01T00:00:00Z'
                                                  : '2027-03-14T00:00:00Z',
                                      });
                            return new Response(null, { status: 204 });
                        };
                        const save = document.querySelector('#save');
                        const complete = () => {
                            for (const f of document.querySelectorAll('input[name]')) s[f.name] = f.value;
                            s.active = 'Y';
                        };
                        window.confirmSave = () => {
                            complete();
                            window.jQuery(document).trigger('widget:' + code + ':installed');
                        };
                        save.onclick = () => {
                            calls.push('SAVE');
                            if (!widget.callbacks.onSave()) throw Error('save blocked');
                            if (test === 'saveError' && calls.filter((x) => x === 'SAVE').length === 1) {
                                window.jQuery(save).trigger('button:save:error');
                                return;
                            }
                            if (test === 'timeout') return;
                            if (test === 'installed') {
                                window.jQuery(document).trigger('widget:' + code + ':installed');
                                return;
                            }
                            complete();
                        };
                        load('script.js').call(widget);
                        if (test === 'adopt') {
                            s.active = 'Y';
                            widget.callbacks.render();
                        } else {
                            widget.callbacks.settings(document.querySelector('#body'));
                        }
                        window.install = () => {
                            if (activated || ['denied', 'preflight', 'early401', 'unavailable', 'duplicate', 'lateToken400', 'token400', 'core400'].includes(test)) s.active = 'Y';
                            if (test === 'lateUUID') setTimeout(() => { s.oauth_client_uuid = uuid; }, 1100);
                            save.classList.remove('js-widget-install');
                            document.querySelector('.js-widget-disable').hidden = false;
                        };
                    },
                    { code, modules, manifest, jq, test },
                );
                assert(await page.isVisible('#save'));
                assert(!(await page.isVisible('.rkrs-af__btn')));
                if (test === 'adopt') {
                    await page.waitForFunction(() => !!window.finishCheck, null, { timeout: 3000 });
                    assert.deepEqual(await page.evaluate(() => calls), ['GET'], context);
                    await page.evaluate(() => widget.callbacks.settings(document.querySelector('#body')));
                }
                await page.evaluate(() => install());
                await page.waitForSelector('#save', { state: 'hidden', timeout: 3000 });
                // A new task lets the mock fetch and Response.json() finish without advancing the fake clock.
                const settle = () => page.evaluate(() => new Promise((resolve) => {
                    const { port1, port2 } = new MessageChannel();
                    port1.onmessage = () => { port1.close(); port2.close(); resolve(); };
                    port2.postMessage(null);
                }));
                await settle();
                assert(!(await page.isVisible('#save')));
                assert(!(await page.isVisible('.widget_settings_block__descr')));
                if (retryTests.includes(test)) {
                    const expectWaiting = async () => {
                        assert.match(await page.innerText('#body'), /Подключаем виджет…/, context);
                        assert.equal(await page.locator('.rkrs-af__btn').count(), 0, context);
                        assert.equal(await page.getByText('Повторить', { exact: true }).count(), 0, context);
                    };
                    const late = ['late', 'lateUUID', 'lateToken400'].includes(test);
                    const waitingForToken = late || test === 'token400';
                    for (const [attempt, delay] of (late ? [500, 1000] : [500, 1000, 2000]).entries()) {
                        await page.clock.runFor(delay - 1);
                        await expectWaiting();
                        assert.equal(await page.evaluate(() => calls.length), waitingForToken ? 0 : attempt + 1, context);
                        if (test !== 'lateUUID') {
                            assert.equal(await page.evaluate(() => tokens), attempt + 1, context);
                        }
                        await page.clock.runFor(1);
                        await settle();
                    }
                    const manual = ['unavailable', 'preflight', 'token400'].includes(test);
                    if (manual) {
                        await page.clock.runFor(13000);
                        assert.match(await page.innerText('#body'), /Не удалось проверить подключение/, context);
                        assert.equal(await page.locator('a[href*="/oauth/"]').count(), 0, context);
                        assert.equal(await page.evaluate(() => tokens), 4, context);
                        assert.deepEqual(await page.evaluate(() => calls), waitingForToken ? [] : Array(4).fill('GET'), context);
                        await page.evaluate(() => { window.recovered = true; });
                        await page.getByRole('button', { name: 'Повторить', exact: true }).evaluate(el => el.click());
                        await settle();
                    }
                    await page.clock.runFor(13000);
                    const tokenCount = test === 'lateUUID' ? 1 : late ? 3 : manual ? 5 : 4;
                    const getCount = waitingForToken ? 1 : tokenCount;
                    assert.deepEqual(await page.evaluate(() => calls), Array(getCount).fill('GET'), context);
                    assert.equal(await page.evaluate(() => tokens), tokenCount, context);
                    assert.equal(await page.evaluate(() => formMounts), 1, context);
                    assert(await page.isVisible('.rkrs-af__btn'), context);
                }
                if (test === 'core400') {
                    await page.clock.runFor(13000);
                    assert.equal(await page.evaluate(() => tokens), 1, context);
                    assert.deepEqual(await page.evaluate(() => calls), ['GET'], context);
                    assert.equal(await page.evaluate(() => formMounts), 0, context);
                    assert.equal(await page.locator('a[href*="/oauth/"]').count(), 0, context);
                }
                if (['adopt', 'duplicate', 'close'].includes(test)) {
                    assert.match(await page.innerText('#body'), /Подключаем виджет…/, context);
                    await page.evaluate(() => {
                        widget.callbacks.render();
                        widget.callbacks.settings(document.querySelector('#body'));
                        window.dispatchEvent(new Event('focus'));
                    });
                    await settle();
                    assert.deepEqual(await page.evaluate(() => calls), ['GET'], context);
                    if (test === 'close') {
                        // Removing the settings modal need not destroy the widget on the card.
                        await page.evaluate(() => document.querySelector('#body').remove());
                        assert(await page.evaluate(() => window.checkSignal.aborted), context);
                    }
                    await page.evaluate(() => window.finishCheck());
                    await settle();
                    if (test === 'close') await page.clock.runFor(13000);
                    assert.deepEqual(await page.evaluate(() => calls), ['GET'], context);
                    assert.equal(await page.evaluate(() => formMounts), test === 'close' ? 0 : 1, context);
                }
                if (['token', 'error', 'saveError', 'installed', 'timeout'].includes(test)) {
                    await page.evaluate(() => document.querySelector('#save').click());
                    assert(!(await page.evaluate(() => window.calls.includes('SAVE'))));
                    await page.fill('[data-rkrs=name]', 'Тест', { timeout: 1800 });
                    if (code === 'rkrs_dynamic_fields') {
                        assert(await page.isHidden('[data-rkrs=promo]'));
                        if (test === 'installed') {
                            await page.click('[data-rkrs=promo-toggle]');
                            assert(await page.locator('[data-rkrs=promo]').evaluate(el => document.activeElement === el));
                            await page.fill('[data-rkrs=promo]', 'demo-10');
                        }
                    } else {
                        assert.equal(await page.locator('[data-rkrs^=promo]').count(), 0);
                    }
                    await page.fill('input[type=tel]', '+79991112233');
                    await page.click('.rkrs-af__btn', { timeout: 1800 });
                    if (test === 'installed') {
                        await page.waitForFunction(() => calls.includes('SAVE'));
                        assert(await page.isDisabled('.rkrs-af__btn'));
                        await page.evaluate(() => window.confirmSave());
                    }
                    if (test === 'timeout') {
                        await page.waitForTimeout(180);
                        assert(await page.evaluate(() => window.calls.includes('SAVE')));
                        await page.clock.runFor(14999);
                        assert(await page.isDisabled('.rkrs-af__btn'));
                        await page.clock.runFor(1);
                        assert(await page.isEnabled('.rkrs-af__btn'));
                        assert.match(await page.innerText('body'), /15 секунд/);
                    }
                    if (test === 'saveError') {
                        await page.getByText(/не сохранила настройки/).waitFor();
                        assert(await page.isEnabled('.rkrs-af__btn'));
                        assert.equal(await page.inputValue('[data-rkrs=name]'), 'Тест');
                        await page.click('.rkrs-af__btn');
                    }
                    await page.waitForTimeout(350);
                }
                const [calls, txt] = await page.evaluate(() => [window.calls, document.body.innerText]);
                console.log(code, test, calls.join(','), txt.slice(0, 55).replaceAll('\n', ' '), errors);
                assert.deepEqual(errors, []);
                const { activationTokens, coreOrigins, formMounts } = await page.evaluate(() =>
                    ({ activationTokens, coreOrigins, formMounts }));
                assert.deepEqual([...new Set(coreOrigins)], [WIDGET_CORE_ORIGIN], context);
                assert.equal(new Set(activationTokens).size, activationTokens.length, context);
                assert(activationTokens.every(token => /^fixture-\d+$/.test(token)), context);
                if (['active', 'expired', 'licenseFail'].includes(test)) assert.equal(formMounts, 0, context);
                if (['token', 'installed', 'saveError'].includes(test)) {
                    assert.equal(calls.filter((x) => x === 'SAVE').length, test === 'saveError' ? 2 : 1);
                    assert.equal(calls.filter((x) => x === 'POST').length, 1);
                    assert(calls.includes('SAVE'));
                    assert(calls.indexOf('POST') < calls.indexOf('SAVE'));
                    assert(!(await page.isVisible('.rkrs-af__btn')));
                    assert.match(txt, /Доступ активирован|Продлён до|Настраивать ничего не нужно/);
                }
                if (test === 'reinstall') {
                    assert.equal(formMounts, 0, context);
                    assert.match(txt, /Доступ активирован|Продлён до|Настраивать ничего не нужно/);
                    await page.evaluate(() => window.reinstall());
                    await page.waitForSelector('.rkrs-af__btn', { timeout: 2000 });
                    assert.equal(await page.evaluate(() => formMounts), 1, context);
                    assert.equal(await page.inputValue('input[type=tel]'), '', context);
                    assert.deepEqual(await page.evaluate(() => calls.filter(c => c !== 'proof')), ['GET', 'GET'], context);
                }
                if (test === 'error') {
                    assert(!calls.includes('SAVE'));
                    assert(await page.isEnabled('.rkrs-af__btn'));
                }
                if (test === 'licenseFail') assert.match(txt, /Повторить/);
                if (['denied', 'revoked', 'revokedEmployee'].includes(test)) {
                    assert.deepEqual(calls, ['GET'], context);
                    assert.equal(formMounts, 0, context);
                    if (test === 'denied') {
                        assert.match(txt, /Недостаточно прав/);
                        assert.doesNotMatch(txt, /Повторить/);
                    }
                    const recovery = page.locator('a[href*="/oauth/"]');
                    assert.equal(await recovery.count(), test === 'revoked' ? 1 : 0, context);
                    if (test === 'revoked') {
                        assert.equal(await recovery.innerText(), 'Восстановить подключение');
                        assert.equal(await recovery.getAttribute('href'),
                            WIDGET_CORE_ORIGIN + '/oauth/amocrm/start?integration_code=' + code + WIDGET_INTEGRATION_SUFFIX);
                    }
                }
                if (test === 'expired')
                    assert.match(txt, /Доступ закончился|Доступ истёк|Динамические поля выключены/);
                if (test === 'active') {
                    assert(!calls.includes('POST'));
                    assert.match(txt, /Доступ активирован|Продлён до|Настраивать ничего не нужно/);
                }
                if (!code.includes('dynamic')) assert(!calls.includes('proof'));
                if (test === 'active' || test === 'expired') {
                    await page.evaluate(() => {
                        document.body.insertAdjacentHTML(
                            'beforeend',
                            '<div id="inbox-notification-7" data-id="7"><div class="notification-inner__avatar"></div><span class="notification-inner__title_message_talk-id">A7</span></div><div class="linked-forms__group-wrapper_main"><div class="linked-form__field"><div class="linked-form__field__label"><span>[/2/] Поле</span></div></div></div>',
                        );
                        widget.system = () => ({ area: 'lcard' });
                        widget.callbacks.render();
                    });
                    if (code === 'rkrs_client_avatar') {
                        await page.waitForSelector('.rkrs-cav-initials', { timeout: 3000 });
                        assert.equal(await page.textContent('.rkrs-cav-initials'), 'АТ');
                        assert.equal(await page.textContent('.rkrs-cav-name'), 'Анна Тест');
                    }
                    if (code === 'rkrs_compact_fields')
                        await page.waitForSelector('.rkrs_compact_fields_linked-form__field', {
                            timeout: 3000,
                        });
                    if (code === 'rkrs_dynamic_fields') {
                        if (test === 'active')
                            await page.waitForFunction(
                                () =>
                                    document.querySelector('.linked-form__field__label').innerText.trim() ===
                                    'Поле',
                                null,
                                { timeout: 3000 },
                            );
                        else assert.equal(await page.textContent('.linked-form__field__label'), '[/2/] Поле');
                    }
                    assert.deepEqual(errors, []);
                }
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
})().catch((e) => {
    console.error(e.stack.slice(0, 1000));
    process.exitCode = 1;
});
