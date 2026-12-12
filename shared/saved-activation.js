define(['./activation-promo.js'], function (promo) {
    'use strict';

    const syncing = new Map();

    // The SDK may destroy the dialog during Save. Resume only for this tab,
    // installer and the exact settings that amoCRM reports as saved.
    async function sync(ctx, request, requireName) {
        if (!ctx || ctx.settings.active !== 'Y') return false;
        const saved = ctx.settings.system_contact;
        if (!saved) return false;
        const pending = sessionStorage.getItem(ctx.key);
        // Keep a rejected form editable on reopen without auto-submitting it on every poll.
        if (pending === 'invalid_promo_code:' + saved) throw promo.invalid();
        if (pending !== saved) return false;
        let contact;
        try { contact = JSON.parse(saved); } catch (_) {}
        if (!contact || (requireName && (typeof contact.name !== 'string' || !contact.name.trim()))) {
            sessionStorage.removeItem(ctx.key);
            return false;
        }
        if (!syncing.has(ctx.key)) {
            const task = request('GET').then(result => {
                if (sessionStorage.getItem(ctx.key) !== saved) return null;
                // An activation status alone cannot confirm application of a pending promo.
                return result.activated && !contact.promo_code ? result : request('POST', contact);
            }).then(result => {
                if (!result?.activated || sessionStorage.getItem(ctx.key) !== saved) return false;
                sessionStorage.removeItem(ctx.key);
                return true;
            }).catch(error => {
                if (error.code === 'invalid_promo_code' && sessionStorage.getItem(ctx.key) === saved) {
                    sessionStorage.setItem(ctx.key, 'invalid_promo_code:' + saved);
                }
                throw error;
            }).finally(() => syncing.delete(ctx.key));
            syncing.set(ctx.key, task);
        }
        return syncing.get(ctx.key);
    }

    return { sync };
});
