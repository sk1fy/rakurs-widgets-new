define(['../platform.js'], function (platform) {
    'use strict';

    const CHECK_MS = 30 * 60 * 1000;
    const OFFLINE_MS = 60 * 1000;
    const REINSTALL_URL = platform.coreOrigin + '/oauth/amocrm/start?integration_code=rkrs_client_avatar';

    function createAccess(widget, onChange, activated) {
        const uuid = widget.get_settings()?.oauth_client_uuid;
        const key = uuid && 'rkrs_client_avatar:access:' + uuid;
        let status = 'checking';
        let lastConfirmed;
        try {
            const stored = key && localStorage.getItem(key);
            if (['active', 'inactive', 'error'].includes(stored)) lastConfirmed = stored;
            if (stored === 'error' || stored === 'inactive') status = stored;
        } catch (_) {}
        let running = false;
        let pending = false;
        let generation = 0;
        let refreshRequested = false;
        let timer;

        async function check() {
            if (!running) return;
            if (pending) { refreshRequested = true; return; }
            pending = true;
            clearTimeout(timer);
            const current = generation;
            const next = await platform.access(widget, activated);
            if (!running || current !== generation) return;
            pending = false;
            const interval = next === 'active' ? CHECK_MS : OFFLINE_MS;
            timer = setTimeout(check, refreshRequested ? 0 : interval);
            refreshRequested = false;
            if (next !== 'offline' && next !== lastConfirmed) {
                lastConfirmed = next;
                try { if (key) localStorage.setItem(key, next); } catch (_) {}
            }
            if (lastConfirmed && lastConfirmed !== status) {
                status = lastConfirmed;
                onChange();
            }
        }

        return {
            getStatus: () => status,
            start() {
                if (running) return;
                running = true;
                void check();
            },
            refresh: check,
            stop() {
                running = false;
                generation++;
                pending = false;
                clearTimeout(timer);
            }
        };
    }

    return { createAccess, REINSTALL_URL };
});
