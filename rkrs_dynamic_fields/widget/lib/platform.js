define(['./deployment.js'], function (deployment) {
    'use strict';

    const activationPath = '/api/v1/widget/activation';

    async function json(url, options) {
        const response = await fetch(url, {
            credentials: 'omit', cache: 'no-store', redirect: 'error', ...options,
            signal: options.signal || AbortSignal.timeout(12000)
        });
        if (!response.ok) {
            const error = Error('Не удалось проверить подключение. Повторите попытку.');
            error.status = response.status;
            error.retryAfter = response.headers.get('Retry-After');
            if (url.endsWith(activationPath)) {
                const problem = await response.json().catch(() => null);
                error.code = problem?.error?.code;
                if (response.status === 422) error.message = 'Не удалось применить промокод. Проверьте код или очистите поле и повторите активацию.';
                if (response.status === 409) error.message = 'Установка изменилась. Откройте настройки заново.';
            }
            throw error;
        }
        return response.json();
    }

    function tokenError(error) {
        if (error?.name === 'TypeError') {
            throw Object.assign(Error('Не удалось связаться с amoCRM. Повторите попытку.'), {
                code: 'activation_fetch_failed'
            });
        }
        if (error?.name === 'SyntaxError') return null;
        // During installation amoCRM can return 400 before issuing a disposable token.
        if ([400, 401, 403, 404].includes(error.status)) error.code = 'activation_token_unavailable';
        throw error;
    }

    async function core(widget, path, method, body, signal) {
        signal?.throwIfAborted();
        const uuid = widget.get_settings()?.oauth_client_uuid;
        if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(uuid)) throw Object.assign(Error('Нет подключения amoCRM'), { code: 'activation_token_unavailable' });
        const tokenResponse = await json('/ajax/v2/integrations/' + uuid + '/disposable_token', {
            credentials: 'same-origin', signal, headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' }
        }).catch(tokenError);
        signal?.throwIfAborted();
        const token = tokenResponse?.token;
        if (typeof token !== 'string' || !token) throw Object.assign(Error('Нет подтверждения amoCRM'), { code: 'activation_token_unavailable' });
        const headers = { 'X-Auth-Token': token, Accept: 'application/json' };
        if (body) headers['Content-Type'] = 'application/json';
        try {
            return await json('https://core.rkrs.ru' + path, { method, headers, signal, body: JSON.stringify(body) });
        } catch (error) {
            if (path === activationPath && method === 'GET' && error?.name === 'TypeError') {
                throw Object.assign(Error('Не удалось проверить подключение. Повторите попытку.'), {
                    code: 'activation_fetch_failed'
                });
            }
            throw error;
        }
    }

    async function access(widget) {
        const { proof } = await core(widget, '/api/v1/widget/platform-access-proof', 'POST');
        if (typeof proof !== 'string' || !proof) throw Error('Нет подтверждения Core');
        const account = window.APP.constant('account').id;
        const result = await json(deployment.origin + '/v1/access/' + encodeURIComponent(account) + '/rkrs_dynamic_fields', {
            headers: { Authorization: 'Bearer ' + proof }
        });
        if (typeof result.active !== 'boolean') throw Error('Некорректный ответ Platform');
        return { status: result.active ? 'active' : 'expired', paidTo: result.valid_until || '' };
    }

    return { core, access };
});
