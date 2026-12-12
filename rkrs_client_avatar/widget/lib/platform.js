define(['./deployment.js', './activation-promo.js'], function (deployment, promo) {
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
            await promo.check(response);
            const error = new Error('HTTP ' + response.status);
            error.status = response.status;
            throw error;
        }
        return response;
    }

    async function core(widget, path, method, body) {
        const uuid = widget.get_settings()?.oauth_client_uuid;
        if (typeof uuid !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(uuid)) {
            throw new Error('Нет подключения amoCRM');
        }
        const response = await request('/ajax/v2/integrations/' + uuid + '/disposable_token', {
            credentials: 'same-origin',
            headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' }
        }).catch(() => { throw new Error('Одноразовый токен amoCRM недоступен'); });
        const { token } = await response.json();
        if (typeof token !== 'string' || !token) throw new Error('Нет подтверждения amoCRM');
        const headers = { 'X-Auth-Token': token, Accept: 'application/json' };
        if (body) headers['Content-Type'] = 'application/json';
        return request(deployment.coreOrigin + path, { method, headers, body: JSON.stringify(body) });
    }

    async function activation(widget, contact) {
        const response = contact
            ? await core(widget, activationPath, 'POST', { name: contact.name, phone: contact.phone, consent_version: 'contact-v1', ...promo.fields(contact.promo_code) })
            : await core(widget, activationPath, 'GET');
        const result = await response.json();
        if (typeof result.activated !== 'boolean' || (contact && !result.activated)) {
            throw new Error('Нет подтверждения активации');
        }
        return result.activated;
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
