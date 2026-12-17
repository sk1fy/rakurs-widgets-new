define(['../activation.js', '../platform.js'], function (activation, platform) {
    'use strict';
    return function createAccess(widget, publish) {
        const flow = activation.flow(widget);
        let running = false;
        let generation = 0;
        let pending = false;
        let inSettings = false;
        let timer, paidTo;

        async function check(opening = false, installing = false) {
            if (!running || pending) return;
            pending = true;
            clearTimeout(timer);
            const current = generation;
            let result;
            let activated = false;
            try {
                activated = await (opening ? flow.open(installing) : flow.status());
                if (current !== generation) return;
                result = activated
                    ? await platform.access(widget)
                    : { status: 'unactivated', paidTo: '' };
            } catch (error) {
                result = { status: 'error', paidTo: '', error };
            }
            if (!running || current !== generation) return;
            pending = false;
            paidTo = result.status === 'active' && result.paidTo;
            if (!inSettings || activated) schedule();
            publish({ ...result, activated });
        }

        function schedule() {
            const delay = paidTo ? Math.min(60000, Math.max(1000, Date.parse(paidTo) - Date.now())) : 60000;
            timer = setTimeout(check, delay);
        }

        function refresh() {
            if (!inSettings) return check();
        }

        return {
            start() { if (!running) { running = true; check(); } },
            refresh,
            open(installing) {
                // Ignore the old publisher but let the settings probe join its GET.
                running = inSettings = true;
                generation++;
                pending = false;
                check(true, installing);
            },
            saved() { if (inSettings) check(); },
            close(installed) {
                inSettings = false;
                flow.close();
                generation++;
                pending = false;
                clearTimeout(timer);
                if (running && installed) schedule();
                else running = false;
            },
            stop() {
                running = false;
                generation++;
                pending = false;
                flow.close();
                clearTimeout(timer);
            }
        };
    };
});
