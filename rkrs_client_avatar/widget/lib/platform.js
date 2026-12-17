define(['./deployment.js'], function (deployment) {
    'use strict';

    const activationPath = '/api/v1/widget/activation';

    async function request(url, options) {
        const response = await fetch(url, {
            credentials: 'omit',
            cache: 'no-store',
            redirect: 'error',
            ...options,
            signal: options.signal || AbortSignal.timeout(12000)
        });
        if (!response.ok) {
            const error = new Error(response.status === 409 ? 'Установка изменилась. Откройте настройки заново.' : 'Не удалось проверить подключение. Повторите попытку.');
            error.status = response.status;
            error.retryAfter = response.headers.get('Retry-After');
            if (url.endsWith(activationPath) || url.endsWith('/widget/connection')) {
                const problem = await response.json().catch(() => null);
                error.code = problem?.error?.code;
            }
            throw error;
        }
        return response;
    }

    function tokenError(error) {
        if (error?.name === 'TypeError') {
            throw Object.assign(Error('Не удалось связаться с amoCRM. Повторите попытку.'), {
                code: 'activation_fetch_failed'
            });
        }
        // During installation amoCRM can return 400 before issuing a disposable token.
        if ([400, 401, 403, 404].includes(error.status)) error.code = 'activation_token_unavailable';
        throw error;
    }

    async function core(widget, path, method, body, signal) {
        signal?.throwIfAborted();
        const uuid = widget.get_settings()?.oauth_client_uuid;
        if (typeof uuid !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(uuid)) {
            throw Object.assign(Error('Нет подключения amoCRM'), { code: 'activation_token_unavailable' });
        }
        const response = await request('/ajax/v2/integrations/' + uuid + '/disposable_token', {
            credentials: 'same-origin', signal,
            headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' }
        }).catch(tokenError);
        const token = (await response.json().catch(() => null))?.token;
        signal?.throwIfAborted();
        if (typeof token !== 'string' || !token) throw Object.assign(Error('Нет подтверждения amoCRM'), { code: 'activation_token_unavailable' });
        const headers = { 'X-Auth-Token': token, Accept: 'application/json' };
        if (body) headers['Content-Type'] = 'application/json';
        try {
            return await request(deployment.coreOrigin + path, { method, headers, signal, body: JSON.stringify(body) });
        } catch (error) {
            if (path === activationPath && method === 'GET' && error?.name === 'TypeError') {
                throw Object.assign(new Error('Не удалось проверить подключение. Повторите попытку.'), {
                    code: 'activation_fetch_failed'
                });
            }
            throw error;
        }
    }

    async function activation(widget, contact, details, signal) {
        const response = contact
            ? await core(widget, activationPath, 'POST', { name: contact.name, phone: contact.phone, consent_version: 'contact-v1', episode: contact.episode })
            : await core(widget, activationPath, 'GET', undefined, signal);
        const result = await response.json();
        if (typeof result.activated !== 'boolean' || (contact && !result.activated)) {
            throw new Error('Нет подтверждения активации');
        }
        return details ? result : result.activated;
    }

    async function access(widget, activated) {
        try {
            const response = await core(widget, '/api/v1/widget/connection', 'GET');
            if (response.status !== 204) return 'offline';
        } catch (error) {
            if (error.code === 'oauth_revoked') return 'oauth_revoked';
            if (error.code !== 'activation_token_unavailable' && [401, 403].includes(error.status)) return 'error';
            return 'offline';
        }
        try {
            const ready = activated ? await activated() : await activation(widget);
            return ready ? 'active' : 'inactive';
        } catch (error) {
            return error.code === 'oauth_revoked' ? 'oauth_revoked' : 'offline';
        }
    }

    return { activation, access, coreOrigin: deployment.coreOrigin };
});
