// Проверка подключения виджета к Core через одноразовый токен amoCRM.
(function (root, factory) {
    if (typeof define === 'function' && define.amd) define([], factory);
    else if (typeof module === 'object' && module.exports) module.exports = factory();
})(this, function () {
    'use strict';

    var CORE = 'https://core.rkrs.ru';
    var ACTIVE_MS = 24 * 60 * 60 * 1000;
    var CHECK_MS = 30 * 60 * 1000;
    var OFFLINE_MS = 60 * 1000;
    var TIMEOUT_MS = 10000;
    var TOKEN_MESSAGE = 'amoCRM не выдала разрешение на запрос. Откройте настройки виджета и повторите.';
    var NETWORK_MESSAGE = 'Не удалось связаться с amoCRM или сервером виджета. Попробуйте ещё раз.';
    var REINSTALL_URL = CORE + '/oauth/amocrm/start?integration_code=rkrs_compact_fields';
    var CLIENT_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

    async function coreRequest(fetcher, clientId, path, method, input, signal) {
        signal?.throwIfAborted();
        if (!CLIENT_ID.test(clientId || '')) return null;
        var tokenResponse = await fetcher('/ajax/v2/integrations/' + clientId + '/disposable_token', {
            credentials: 'same-origin',
            signal: signal,
            cache: 'no-store',
            headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' }
        }, TIMEOUT_MS);
        if (!tokenResponse.ok) {
            if (path !== '/api/v1/widget/activation') return null;
        // During installation amoCRM can return 400 before issuing a disposable token.
            var unavailable = [400, 401, 403, 404].includes(tokenResponse.status);
            throw Object.assign(new Error(unavailable ? TOKEN_MESSAGE : NETWORK_MESSAGE), {
                code: unavailable ? 'activation_token_unavailable' : undefined,
                status: tokenResponse.status,
                retryAfter: tokenResponse.headers.get('Retry-After')
            });
        }
        var token = (await tokenResponse.json().catch(() => null))?.token;
        signal?.throwIfAborted();
        if (typeof token !== 'string' || !token) return null;

        var options = {
            method: method,
            signal: signal,
            credentials: 'omit',
            cache: 'no-store',
            headers: { 'X-Auth-Token': token, Accept: 'application/json' }
        };
        if (input) {
            options.headers['Content-Type'] = 'application/json';
            options.body = JSON.stringify(input);
        }
        return fetcher(CORE + path, options, TIMEOUT_MS);
    }

    async function checkConnection(fetcher, clientId) {
        var response = await coreRequest(fetcher, clientId, '/api/v1/widget/connection', 'GET');
        if (!response) return 'offline';
        if (response.status === 204) return 'active';
        if (response.status === 401 || response.status === 403) {
            var reason = await response.json().catch(() => null);
            return reason?.error?.code === 'oauth_revoked' ? 'oauth_revoked' : 'error';
        }
        return 'offline';
    }

    async function activation(fetcher, clientId, contact, details, signal) {
        var input = contact && { name: contact.name, phone: contact.phone, consent_version: 'contact-v1', episode: contact.episode };
        var response;
        try {
            response = await coreRequest(fetcher, clientId, '/api/v1/widget/activation', input ? 'POST' : 'GET', input, signal);
        } catch (error) {
            if (signal?.aborted || error?.status) throw error;
            // A rejected CORS preflight hides the HTTP status from fetch.
            if (!input && error?.name === 'TypeError') {
                throw Object.assign(new Error(NETWORK_MESSAGE), { code: 'activation_fetch_failed' });
            }
            throw new Error(NETWORK_MESSAGE);
        }
        if (!response) {
            throw Object.assign(new Error(TOKEN_MESSAGE), {
                code: 'activation_token_unavailable'
            });
        }
        var result = await response.json().catch(function () { return null; });
        if (!response.ok) {
            var problem = result?.error;
            var message = 'Сервер временно не смог проверить активацию. Попробуйте ещё раз.';
            if (problem?.code === 'activation_changed') message = 'Установка изменилась. Откройте настройки заново.';
            if (problem?.code === 'invalid_activation_contact') message = 'Проверьте имя и номер телефона.';
            if (problem?.code === 'activation_profile_unavailable') message = 'Не удалось получить профиль пользователя из amoCRM. Попробуйте ещё раз.';
            if (response.status === 401 || response.status === 403 || problem?.code === 'activation_unavailable') {
                message = 'Сервер не подтвердил доступ к установке.';
            }
            if (CLIENT_ID.test(problem?.request_id || '')) message += ' Код запроса: ' + problem.request_id;
            throw Object.assign(new Error(message), { code: problem?.code, status: response.status, retryAfter: response.headers.get('Retry-After') });
        }
        if (typeof result?.activated !== 'boolean') throw new Error('Сервер не подтвердил состояние активации. Попробуйте ещё раз.');
        return details ? result : result.activated;
    }

    function createAccess(options) {
        var fetcher = options.fetcher;
        var later = options.setTimeout || function (fn, ms) { return setTimeout(fn, ms); };
        var cancel = options.clearTimeout || function (id) { clearTimeout(id); };
        var onChange = options.onChange || function () {};
        var now = options.now || function () { return Date.now(); };
        var cache = options.cache || { get: function () { return null; }, set: function () {} };
        var running = false, pending = false, again = false, timer = null, generation = 0;

        // Прошлый ответ сервера из браузера: «active» живёт сутки, «error» — до следующей проверки
        // (виджет сразу стартует выключенным, без мигания полей).
        var saved = readCache();
        var status = saved ? saved.status : 'checking';

        function readCache() {
            try {
                var c = JSON.parse(cache.get() || 'null');
                if (!c || (c.status !== 'active' && c.status !== 'error')) return null;
                if (c.status === 'active' && !(now() - c.at < ACTIVE_MS)) return null;
                return c;
            } catch (e) { return null; }
        }

        function publish(next) {
            if (next === 'active' || next === 'error') {
                try { cache.set(JSON.stringify({ status: next, at: now() })); } catch (e) {}
            }
            if (next === status) return;
            status = next;
            onChange(status);
        }

        function delay() {
            if (status === 'offline' || status === 'inactive') return OFFLINE_MS;
            return status === 'active' ? ACTIVE_MS : CHECK_MS;
        }

        function schedule(ms) {
            if (timer) cancel(timer);
            timer = later(check, ms == null ? delay() : ms);
        }

        function check() {
            if (!running || pending) return;
            pending = true;
            var current = generation;
            checkConnection(fetcher, options.clientId)
                .then(async function (next) {
                    if (next !== 'active' || !options.activated) return next;
                    return await options.activated() ? 'active' : 'inactive';
                })
                .catch(function (error) { return error.code === 'oauth_revoked' ? 'oauth_revoked' : 'offline'; })
                .then(function (next) {
                    if (!running || current !== generation) return;
                    // Уже было подтверждено — разовый сбой связи не сбрасывает «active».
                    if (next === 'offline' && status === 'active') next = 'active';
                    publish(next);
                })
                .then(function () {
                    if (current !== generation) return;
                    pending = false;
                    if (running) schedule(again ? 0 : undefined);
                    again = false;
                });
        }

        return {
            getStatus: function () { return status; },
            // Доступ подтверждён меньше суток назад — к серверу не идём до конца этих суток.
            start: function () {
                if (running) return;
                running = true;
                var c = readCache();
                if (c && c.status === 'active') schedule(Math.max(0, ACTIVE_MS - (now() - c.at)));
                else check();
            },
            refresh: function () { running = true; if (pending) again = true; else check(); },
            stop: function () {
                running = false;
                generation += 1;
                pending = false;
                if (timer) cancel(timer);
                timer = null;
            }
        };
    }

    return { activation: activation, checkConnection: checkConnection, createAccess: createAccess, REINSTALL_URL: REINSTALL_URL, ACTIVE_MS: ACTIVE_MS, CHECK_MS: CHECK_MS, OFFLINE_MS: OFFLINE_MS };
});
