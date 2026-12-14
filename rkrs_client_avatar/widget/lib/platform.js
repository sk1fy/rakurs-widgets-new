define(['./deployment.js'], function (deployment) {
    'use strict';

    const activationPath = '/api/v1/widget/activation';

    async function request(url, options) {
        const response = await fetch(url, {
            credentials: 'omit',
            cache: 'no-store',
            redirect: 'error',
            signal: AbortSignal.timeout(12000),
            ...options
        });
        if (!response.ok) {
            const error = new Error(response.status === 409 ? 'Установка изменилась. Откройте настройки заново.' : 'Не удалось проверить подключение. Повторите попытку.');
            error.status = response.status;
            throw error;
        }
        return response;
    }

    function tokenError(error) {
        if ([401, 403, 404].includes(error.status)) error.code = 'activation_token_unavailable';
        throw error;
    }

    async function core(widget, path, method, body) {
        const uuid = widget.get_settings()?.oauth_client_uuid;
        if (typeof uuid !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(uuid)) {
            throw Object.assign(Error('Нет подключения amoCRM'), { code: 'activation_token_unavailable' });
        }
        const response = await request('/ajax/v2/integrations/' + uuid + '/disposable_token', {
            credentials: 'same-origin',
            headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' }
        }).catch(tokenError);
        const { token } = await response.json();
        if (typeof token !== 'string' || !token) throw Object.assign(Error('Нет подтверждения amoCRM'), { code: 'activation_token_unavailable' });
        const headers = { 'X-Auth-Token': token, Accept: 'application/json' };
        if (body) headers['Content-Type'] = 'application/json';
        return request(deployment.coreOrigin + path, { method, headers, body: JSON.stringify(body) });
    }

    async function activation(widget, contact, details) {
        const response = contact
            ? await core(widget, activationPath, 'POST', { name: contact.name, phone: contact.phone, consent_version: 'contact-v1', episode: contact.episode })
            : await core(widget, activationPath, 'GET');
        const result = await response.json();
        if (typeof result.activated !== 'boolean' || (contact && !result.activated)) {
            throw new Error('Нет подтверждения активации');
        }
        return details ? result : result.activated;
    }

    async function access(widget) {
        try {
            const response = await core(widget, '/api/v1/widget/connection', 'GET');
            if (response.status !== 204) return 'offline';
            return await activation(widget) ? 'active' : 'inactive';
        } catch (error) {
            if (error.status === 401 || error.status === 403) return 'error';
            return 'offline';
        }
    }

    return { activation, access, coreOrigin: deployment.coreOrigin };
});
