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
    const confirmed = new Set();

    function watchSettings(widget, target, ready) {
        const scope = target.closest('.modal, .modal-window, .widget-settings') ||
            target.closest('.widget_settings_block') || target;
        const observer = new MutationObserver(check);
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
            if (visible('.js-widget-install')) return;
            if (widget.get_settings().active !== 'Y' && !visible(saveButton) && !visible('.js-widget-disable')) return;
            observer.disconnect();
            scope.classList.add('rkrs-activated-settings');
            scope.addEventListener?.('click', guardSave, true);
            ready(scope);
        }
        observer.observe(scope, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
        check();
        return () => {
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

    function create(widget, product, field, request) {
        const settings = () => widget.get_settings();
        const key = () => keyFor(widget, product);
        const changed = () => Error('Установка изменилась. Откройте настройки и подтвердите данные заново.');
        let current;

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
            const waiter = waiting.get(key());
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

        async function check(k) {
            const result = await request();
            if (key() !== k) throw changed();
            if (typeof result?.activated !== 'boolean') throw Error('Сервер не подтвердил состояние активации.');
            if (result.activated) {
                confirmed.add(k);
                write(k, null);
            } else {
                confirmed.delete(k);
                if (!waiting.has(k)) expected.delete(k);
                if (typeof result.episode !== 'string' || !result.episode) throw Error('Не удалось проверить установку. Повторите попытку.');
                const draft = read(k);
                if (draft && draft.episode !== result.episode) write(k, null);
            }
            return { key: k, activated: result.activated, episode: result.episode };
        }

        async function status() {
            const k = key();
            background();
            try {
                current = await check(k);
                return current.activated && nativeSaved(k);
            } catch (error) {
                if (settings().active !== 'Y' && !confirmed.has(k) && error.code === 'activation_token_unavailable') {
                    current = { key: k, activated: false };
                    return false;
                }
                throw error;
            }
        }

        // Capture the form's identity once. Periodic checks must never rebind consent.
        function bind(host, scope, done) {
            const form = current;
            if (!form) throw changed();
            let k = form.key;
            let episode = form.episode;
            async function submit(contact) {
                // amoCRM may only populate the UUID after the form appeared.
                if (!episode && k === keyFor(widget, product, null)) k = key();
                if (key() !== k) throw changed();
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
                    if (!fresh.activated) {
                        if (!contact || (episode && episode !== fresh.episode)) throw changed();
                        episode = fresh.episode;
                        const draft = { contact, episode: fresh.episode, expires: Date.now() + 600000 };
                        write(k, draft);
                        try {
                            const result = await request({ ...contact, episode: fresh.episode });
                            if (key() !== k || result?.activated !== true) throw Error('Сервер не подтвердил активацию. Повторите попытку.');
                        } catch (error) {
                            write(k, { ...draft, error: error.message });
                            throw error;
                        }
                        confirmed.add(k);
                        write(k, null);
                    }
                    if (!nativeSaved(k)) {
                        if (!host.isConnected) throw changed();
                        await waitForSave(host, scope, k, window.crypto.randomUUID());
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
        return { status, bind, initial, background, dispose };
    }

    function freeSettings(widget, target, flow, form, className, success, reconnect) {
        let wrap;
        async function render(scope) {
            wrap.textContent = 'Проверяем активацию…';
            const done = () => { if (wrap.isConnected) success(wrap); };
            try {
                if (await flow.status()) return done();
                if (!wrap.isConnected) return;
                const submit = flow.bind(wrap, scope, done);
                if (submit) form.mount(wrap, submit, done, flow.initial());
            } catch (error) {
                if (!wrap.isConnected) return;
                wrap.textContent = (error.message || 'Не удалось проверить активацию.') + ' ';
                const retry = document.createElement('button');
                retry.type = 'button';
                retry.className = 'button-input';
                retry.textContent = 'Повторить';
                retry.onclick = () => render(scope);
                wrap.appendChild(retry);
                if (reconnect && [401, 403].includes(error.status)) {
                    const link = document.createElement('a');
                    link.href = reconnect;
                    link.target = '_blank';
                    link.rel = 'noopener noreferrer';
                    link.textContent = 'Восстановить подключение';
                    wrap.append(' ', link);
                }
            }
        }
        const stop = watchSettings(widget, target, scope => {
            wrap = document.createElement('div');
            wrap.className = className;
            const fields = target.querySelector('.widget_settings_block__fields, #widget_settings__fields_wrapper');
            if (fields) fields.before(wrap); else target.appendChild(wrap);
            void render(scope);
        });
        return () => { flow.dispose(wrap); stop(); wrap?.remove(); };
    }

    return { watchSettings, create, freeSettings };
});
