define(['jquery'], function ($) {
    'use strict';

    const saveButton = '.js-widget-save:not(.js-widget-install):not(.js-widget-disable)';
    const saveTimeout = 15000;
    const permitted = new WeakSet();
    const uncertainButtons = new WeakSet();
    // Retain only a nonce across SDK remounts after an unconfirmed native save.
    const expected = new Map();
    const pending = new Map();
    const waiting = new Map();
    const drafts = new Map();

    function watchSettings(widget, target, ready, closed) {
        const scope = target.closest('.modal, .modal-window, .widget-settings') ||
            target.closest('.widget_settings_block') || target;
        let installing = false;
        const observer = new MutationObserver(check);
        const removal = closed && new MutationObserver(() => {
            if (!target.isConnected) closed();
        });
        function visible(selector) {
            return Array.from(scope.querySelectorAll(selector)).some(button => {
                for (let node = button; node; node = node.parentElement) {
                    const style = getComputedStyle(node);
                    if (node.hidden || style.display === 'none' || style.visibility === 'hidden') return false;
                    if (node === scope) break;
                }
                return true;
            });
        }
        function guardSave(event) {
            const button = event.target.closest?.(saveButton);
            if (button && !permitted.delete(button)) {
                event.preventDefault();
                event.stopImmediatePropagation();
            }
        }
        function check() {
            if (visible('.js-widget-install')) { installing = true; return; }
            let active;
            try { active = widget.get_settings()?.active === 'Y'; } catch (_) { /* SDK not ready. */ }
            if (!active && !visible(saveButton) && !visible('.js-widget-disable')) return;
            observer.disconnect();
            scope.classList.add('rkrs-activated-settings');
            scope.addEventListener?.('click', guardSave, true);
            ready(scope, installing || !active);
        }
        observer.observe(scope, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
        removal?.observe(document.documentElement, { childList: true, subtree: true });
        check();
        return () => {
            removal?.disconnect();
            observer.disconnect();
            scope.removeEventListener?.('click', guardSave, true);
            scope.classList.remove('rkrs-activated-settings');
        };
    }

    function keyFor(widget, product, client = widget.get_settings().oauth_client_uuid) {
        const account = window.APP.constant('account')?.id;
        const user = window.APP.constant('user')?.id;
        if (!account || !user) throw Error('Откройте настройки виджета заново.');
        return ['rkrs.activation', product, account, client || product, user].join('.');
    }

    function write(key, draft) {
        if (draft) drafts.set(key, draft); else drafts.delete(key);
        try {
            if (draft) window.sessionStorage.setItem(key, JSON.stringify(draft));
            else window.sessionStorage.removeItem(key);
        } catch (_) { /* Memory still covers the current page. */ }
    }

    function read(key) {
        let draft = drafts.get(key);
        try { if (!draft) draft = JSON.parse(window.sessionStorage.getItem(key)); } catch (_) {}
        if (draft && draft.expires > Date.now() && draft.contact) return draft;
        if (draft) write(key, null);
        return null;
    }

    function prepareSave(scope, field, id) {
        const input = scope.querySelector('input[name="' + field + '"]');
        if (!input || scope.isConnected === false) throw Error('Откройте настройки виджета заново.');
        input.value = id;
        for (const type of ['input', 'change']) input.dispatchEvent(new Event(type, { bubbles: true }));
        const button = scope.querySelector(saveButton);
        if (!button || button.disabled || button.isConnected === false ||
            button.getAttribute('aria-disabled') === 'true' || button.closest?.('.button-input-disabled, [disabled]')) {
            throw Error('Сохранение в amoCRM пока недоступно. Повторите попытку.');
        }
        return button;
    }

    const pauses = [500, 1000, 2000];
    const startupLimit = 12000;

    function transient(error, installing) {
        if (error.code === 'activation_token_unavailable') return true;
        if (['permission_denied', 'oauth_revoked', 'signature_invalid', 'material_mismatch',
            'replay', 'account_mismatch', 'activation_changed'].includes(error.code)) return false;
        if ([408, 429, 500, 502, 503, 504].includes(error.status)) return true;
        if (error.code === 'activation_fetch_failed' || error.name === 'TypeError' ||
            error.name === 'TimeoutError' || error.name === 'AbortError') return true;
        return installing && ([401, 403].includes(error.status) || error.code === 'activation_unavailable');
    }

    function retryTime(error) {
        if (![429, 503].includes(error.status) || !error.retryAfter) return 0;
        const value = error.retryAfter.trim();
        return /^\d+$/.test(value) ? Date.now() + Number(value) * 1000 : Date.parse(value) || 0;
    }

    // A normal access check has one attempt. Opening settings can adopt it,
    // including elapsed time, without starting another token request.
    function createProbe(read, context) {
        let job;
        let blockedUntil = 0;
        let blockedContext;
        let installUntil = 0;

        function cancel() {
            if (!job) return;
            const previous = job;
            job = null;
            previous.controller.abort();
        }

        function run(interactive, installing) {
            const identity = context();
            if (job && job.identity && job.identity !== identity) cancel();
            if (job) {
                if (interactive) {
                    job.interactive = true;
                    job.installing = installing;
                }
                return job.promise;
            }
            const controller = new AbortController();
            const signal = controller.signal;
            const deadline = Date.now() + startupLimit;
            const state = job = { identity, controller, interactive, installing };
            let timer;
            const timeout = setTimeout(() => controller.abort(), startupLimit);
            const aborted = new Promise((_, reject) => {
                signal.addEventListener('abort', () => reject(Error('Проверка прервана.')), { once: true });
            });
            async function poll() {
                for (let i = 0; ; i++) {
                    signal.throwIfAborted();
                    const next = context();
                    if ((state.identity && state.identity !== next) || Date.now() >= deadline) throw Error('Проверка прервана.');
                    // The first usable UUID fixes the scope for the remaining attempts.
                    if (!state.identity) state.identity = next;
                    try {
                        if (!next) throw Object.assign(Error('Ожидаем подключения amoCRM.'), {
                            code: 'activation_token_unavailable'
                        });
                        if (blockedContext === next && blockedUntil > Date.now()) {
                            throw Object.assign(Error(), { blockedUntil });
                        }
                        const result = await read(next, signal);
                        signal.throwIfAborted();
                        if (Date.now() >= deadline) throw Error('Время проверки истекло.');
                        return result;
                    } catch (error) {
                        signal.throwIfAborted();
                        const until = retryTime(error);
                        if (until > Date.now()) {
                            blockedUntil = error.blockedUntil = until;
                            blockedContext = state.identity;
                        }
                        const delay = Math.max(pauses[i] || 0, until - Date.now());
                        if (!state.interactive || i === pauses.length || !transient(error, state.installing || Date.now() < installUntil) ||
                            Date.now() + delay >= deadline) throw error;
                        await new Promise(resolve => { timer = setTimeout(resolve, delay); });
                    }
                }
            }
            state.promise = Promise.race([poll(), aborted]).finally(() => {
                clearTimeout(timeout);
                clearTimeout(timer);
                if (job === state) job = null;
            });
            return state.promise;
        }
        return {
            run, cancel,
            installed() { installUntil = Date.now() + startupLimit; }
        };
    }

    function showError(host, error, retry, reconnect) {
        if (error.code === 'permission_denied') {
            host.textContent = 'Недостаточно прав для проверки активации. Обратитесь к администратору.';
            return;
        }
        if (error.code === 'oauth_revoked') {
            host.textContent = reconnect ? 'Подключение отозвано. ' : 'Подключение отозвано. Обратитесь к администратору.';
            if (reconnect) {
                const link = document.createElement('a');
                link.href = reconnect;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                link.textContent = 'Восстановить подключение';
                host.appendChild(link);
            }
            return;
        }
        host.textContent = 'Не удалось проверить подключение. ';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button-input';
        button.textContent = 'Повторить';
        button.onclick = () => {
            if (button.disabled || !button.isConnected) return;
            if (Date.now() < error.blockedUntil) {
                button.textContent = 'Повторить после ' + new Date(error.blockedUntil).toLocaleTimeString('ru-RU');
                return;
            }
            button.disabled = true;
            retry();
        };
        host.appendChild(button);
    }

    function create(widget, product, field, request) {
        const settings = () => widget.get_settings();
        const key = () => keyFor(widget, product);
        const changed = () => Error('Установка изменилась. Откройте настройки и подтвердите данные заново.');
        let current, opening;
        let readyUntil = 0;

        function installed() {
            probe.installed();
            background();
        }
        function identity() {
            try { return settings()?.oauth_client_uuid ? key() : null; }
            catch (_) { return null; }
        }
        const probe = createProbe(check, identity);

        function matches(id) {
            const value = settings();
            return value.active === 'Y' && value[field] === id;
        }

        function nativeSaved(k) {
            const id = expected.get(k);
            if (!id) return settings().active === 'Y';
            if (!matches(id)) return false;
            expected.delete(k);
            return true;
        }

        function background() {
            if (!waiting.size) return;
            const waiter = waiting.get(identity());
            if (waiter && matches(waiter.id)) waiter.resolve();
        }

        function dispose(host) {
            for (const waiter of waiting.values()) {
                if (waiter.host === host) waiter.cancel();
            }
        }

        async function waitForSave(host, scope, k, id) {
            const button = prepareSave(scope, field, id);
            const code = settings().widget_code;
            const installed = typeof code === 'string' && /^[a-zA-Z0-9_-]+$/.test(code)
                ? 'widget:' + code + ':installed' : null;
            const doc = typeof $ === 'function' && installed ? $(document) : null;
            const modal = typeof $ === 'function' ? $(scope) : null;
            let pollTimer, deadline, onError, verify;
            let clicked = false, failed = false;
            try {
                await new Promise((resolve, reject) => {
                    const cancel = () => reject(changed());
                    waiting.set(k, { id, host, resolve, cancel });
                    // Events can be synchronous, missing, or for another widget instance.
                    // Only the saved marker of this attempt proves success.
                    verify = () => {
                        try {
                            if (key() !== k || waiting.get(k)?.id !== id) return cancel();
                            if (matches(id)) return resolve();
                            if (!host.isConnected) cancel();
                        } catch (error) { reject(error); }
                    };
                    onError = event => {
                        if (!host.isConnected || !scope.contains(button) ||
                            event.target?.closest?.(saveButton) !== button ||
                            scope.querySelector('input[name="' + field + '"]')?.value !== id) return;
                        // The SDK error has no attempt ID. A timed-out click on the
                        // same DOM node may still produce a delayed error.
                        if (uncertainButtons.has(button)) return verify();
                        failed = true;
                        reject(Error('Контакт подтверждён. amoCRM не сохранила настройки. Повторите попытку.'));
                    };
                    doc?.on(installed, verify);
                    modal?.on('button:save:error', onError);
                    deadline = setTimeout(() => {
                        verify();
                        reject(Error('Контакт подтверждён. За 15 секунд amoCRM не подтвердила сохранение. Повторите попытку.'));
                    }, saveTimeout);
                    if (!host.isConnected || key() !== k) return cancel();
                    clicked = true;
                    expected.set(k, id);
                    permitted.add(button);
                    try { button.click(); } finally { permitted.delete(button); }
                    function poll() {
                        verify();
                        pollTimer = setTimeout(poll, 250);
                    }
                    poll();
                });
                if (expected.get(k) === id) expected.delete(k);
            } catch (error) {
                if (clicked && !failed) uncertainButtons.add(button);
                throw error;
            } finally {
                clearTimeout(deadline);
                clearTimeout(pollTimer);
                waiting.delete(k);
                doc?.off(installed, verify);
                modal?.off('button:save:error', onError);
            }
        }

        async function check(k, signal) {
            const result = await request(undefined, signal);
            signal?.throwIfAborted();
            if (key() !== k) throw changed();
            if (typeof result?.activated !== 'boolean') throw Error('Сервер не подтвердил состояние активации.');
            if (result.activated) {
                write(k, null);
            } else {
                if (!waiting.has(k)) expected.delete(k);
                if (typeof result.episode !== 'string' || !result.episode) throw Error('Не удалось проверить установку. Повторите попытку.');
                const draft = read(k);
                if (draft && draft.episode !== result.episode) write(k, null);
            }
            return { key: k, activated: result.activated, episode: result.episode };
        }

        function close() {
            current = null;
            readyUntil = 0;
            opening = null;
            probe.cancel();
        }

        function open(installing) {
            background();
            current = null;
            readyUntil = 0;
            const task = probe.run(true, installing).then(result => {
                if (opening !== task || result.key !== key()) throw changed();
                current = result;
                const ready = result.activated && nativeSaved(result.key);
                if (ready) readyUntil = Date.now() + 1000;
                return ready;
            });
            opening = task;
            return task;
        }

        async function status() {
            background();
            // Share the result with an immediate access refresh only in this window.
            // While a form or retry is visible, focus must not start another cycle.
            if (opening && (!readyUntil || Date.now() < readyUntil)) {
                if (current && current.key !== identity()) throw changed();
                return opening;
            }
            opening = null;
            const result = await probe.run(false, false);
            if (result.key !== key()) throw changed();
            current = result;
            return result.activated && nativeSaved(result.key);
        }

        // Capture the form's identity once. Periodic checks must never rebind consent.
        function bind(host, scope, done) {
            const form = current;
            if (!form) throw changed();
            const k = form.key;
            const episode = form.episode;
            async function submit(contact) {
                if (!host.isConnected || key() !== k) throw changed();
                if (pending.has(k)) return pending.get(k);
                const task = (async () => {
                    // A retry may follow a lost response to a successful POST.
                    let fresh;
                    try { fresh = await check(k); }
                    catch (error) {
                        if (error.code === 'activation_token_unavailable') {
                            throw Error('amoCRM пока не выдала доступ. Повторите активацию. Если ошибка сохранится, проверьте подключение интеграции.');
                        }
                        throw error;
                    }
                    if (!host.isConnected) throw changed();
                    if (!fresh.activated) {
                        if (!contact || (episode && episode !== fresh.episode)) throw changed();
                        const draft = { contact, episode: fresh.episode, expires: Date.now() + 600000 };
                        write(k, draft);
                        try {
                            const result = await request({ ...contact, episode: fresh.episode });
                            if (key() !== k || result?.activated !== true) throw Error('Сервер не подтвердил активацию. Повторите попытку.');
                        } catch (error) {
                            if (error.code === 'activation_changed') write(k, null);
                            else write(k, { ...draft, error: error.message });
                            throw error;
                        }
                        write(k, null);
                    }
                    if (!nativeSaved(k)) {
                        if (!host.isConnected) throw changed();
                        await waitForSave(host, scope, k, window.crypto.randomUUID());
                    }
                    if (opening && host.isConnected && key() === k) {
                        readyUntil = Date.now() + 1000;
                        opening = Promise.resolve(true);
                    }
                    return true;
                })().finally(() => pending.delete(k));
                pending.set(k, task);
                return task;
            }
            if (!form.activated) return submit;

            // Core already has the contact, but a previous native save did not complete.
            host.innerHTML = '<p role="status">Контакт подтверждён. Завершите подключение в amoCRM.</p>' +
                '<button type="button" class="button-input">Завершить подключение</button>';
            const button = host.querySelector('button');
            button.onclick = async event => {
                event.preventDefault();
                event.stopPropagation();
                if (button.disabled) return;
                button.disabled = true;
                try {
                    await submit();
                    if (host.isConnected) done();
                } catch (error) {
                    host.querySelector('[role=status]').textContent = error.message;
                    button.disabled = false;
                }
            };
            return null;
        }

        function initial() {
            const draft = read(key());
            if (draft?.episode && draft.episode === current?.episode) return { ...draft.contact, error: draft.error };
            return settings();
        }
        return { status, open, close, bind, initial, background, installed, dispose };
    }

    function freeSettings(widget, target, flow, form, className, success, reconnect) {
        let wrap, closed = false;
        async function render(scope, installing) {
            wrap.textContent = 'Подключаем виджет…';
            const done = () => { if (wrap.isConnected) success(wrap); };
            try {
                if (await flow.open(installing)) return done();
                if (!wrap.isConnected) return;
                const submit = flow.bind(wrap, scope, done);
                if (submit) form.mount(wrap, submit, done, flow.initial());
            } catch (error) {
                if (wrap.isConnected) showError(wrap, error, () => render(scope, installing), reconnect);
            }
        }
        function close() {
            if (closed) return;
            closed = true;
            flow.close();
            flow.dispose(wrap);
            stop();
            wrap?.remove();
        }
        const stop = watchSettings(widget, target, (scope, installing) => {
            wrap = document.createElement('div');
            wrap.className = className;
            const fields = target.querySelector('.widget_settings_block__fields, #widget_settings__fields_wrapper');
            if (fields) fields.before(wrap); else target.appendChild(wrap);
            void render(scope, installing);
        }, close);
        close.attached = () => !closed && (!wrap || wrap.isConnected);
        return close;
    }

    return { watchSettings, create, freeSettings, showError };
});
