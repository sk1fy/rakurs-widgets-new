define(['../platform.js'], function (platform) {
    'use strict';

    const CHECK_MS = 30 * 60 * 1000;
    const OFFLINE_MS = 60 * 1000;
    const REINSTALL_URL = 'https://wa.me/79214377886';

    function createAccess(widget, onChange) {
        let status = 'checking';
        let running = false;
        let pending = false;
        let generation = 0;
        let timer;

        async function check() {
            if (!running || pending) return;
            pending = true;
            clearTimeout(timer);
            const current = generation;
            const next = await platform.access(widget);
            if (!running || current !== generation) return;
            pending = false;
            timer = setTimeout(check, next === 'offline' ? OFFLINE_MS : CHECK_MS);
            if (next !== status) {
                status = next;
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
