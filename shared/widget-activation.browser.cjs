const { chromium } = require(process.cwd() + '/rkrs_activity_panel/web-panel/node_modules/playwright');
const fs = require('fs'),
    assert = require('node:assert/strict'),
    cp = require('child_process');
// Run after packaging all three widgets. Pass the path to a local browser build of jQuery.
const jq = fs.readFileSync(process.argv[2], 'utf8');
(async () => {
    const browser = await chromium.launch();
    try {
        for (const code of ['rkrs_client_avatar', 'rkrs_compact_fields', 'rkrs_dynamic_fields']) {
            const zip = code + '/dist/widget.zip',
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
                'late',
                'error',
                'active',
                'denied',
                ...(code.endsWith('dynamic_fields') ? ['expired', 'licenseFail'] : []),
            ]) {
                const page = await browser.newPage();
                if (test === 'timeout') {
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
                                ({ account: { id: 135 }, user: { id: 17 }, user_rights: { is_admin: true } })[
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
                        window.calls = [];
                        let activated = ['active', 'expired', 'licenseFail'].includes(test);
                        window.fetch = async (url, opts = {}) => {
                            if (url.includes('/inbox/list'))
                                return Response.json({
                                    _embedded: { talks: [{ id: 7, contact: { name: 'Анна Тест' } }] },
                                });
                            if (url.includes('disposable_token'))
                                return test === 'late' && s.active === 'N'
                                    ? new Response(null, { status: 401 })
                                    : Response.json({ token: 'fixture' });
                            if (url.endsWith('/activation')) {
                                calls.push(opts.method);
                                if (test === 'denied') return new Response(null, { status: 401 });
                                if (opts.method === 'POST') {
                                    if (JSON.parse(opts.body).promo_code !== (test === 'installed' && code === 'rkrs_dynamic_fields' ? 'DEMO-10' : undefined))
                                        throw Error('unexpected promo');
                                    if (JSON.parse(opts.body).episode !== 'scope')
                                        throw Error('scope missing');
                                    if (test === 'error') return new Response(null, { status: 503 });
                                    activated = true;
                                }
                                return Response.json({ activated, episode: 'scope' });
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
                        widget.callbacks.settings(document.querySelector('#body'));
                        window.install = () => {
                            if (activated || test === 'denied') s.active = 'Y';
                            save.classList.remove('js-widget-install');
                            document.querySelector('.js-widget-disable').hidden = false;
                        };
                    },
                    { code, modules, manifest, jq, test },
                );
                assert(await page.isVisible('#save'));
                assert(!(await page.isVisible('.rkrs-af__btn')));
                await page.evaluate(() => install());
                await page.waitForSelector('#save', { state: 'hidden', timeout: 3000 });
                await page.waitForTimeout(150);
                assert(!(await page.isVisible('#save')));
                assert(!(await page.isVisible('.widget_settings_block__descr')));
                if (['token', 'late', 'error', 'saveError', 'installed', 'timeout'].includes(test)) {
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
                if (test === 'late') {
                    assert(!calls.includes('SAVE'));
                    assert(!calls.includes('POST'));
                    assert(await page.isEnabled('.rkrs-af__btn'));
                }
                if (['token', 'installed', 'saveError'].includes(test)) {
                    assert.equal(calls.filter((x) => x === 'SAVE').length, test === 'saveError' ? 2 : 1);
                    assert.equal(calls.filter((x) => x === 'POST').length, 1);
                    assert(calls.includes('SAVE'));
                    assert(calls.indexOf('POST') < calls.indexOf('SAVE'));
                    assert(!(await page.isVisible('.rkrs-af__btn')));
                    assert.match(txt, /Доступ активирован|Продлён до|Настраивать ничего не нужно/);
                }
                if (test === 'error') {
                    assert(!calls.includes('SAVE'));
                    assert(await page.isEnabled('.rkrs-af__btn'));
                }
                if (test === 'denied' || test === 'licenseFail') assert.match(txt, /Повторить/);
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
