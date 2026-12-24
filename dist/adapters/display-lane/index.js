"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DisplayLane = void 0;
exports.showAside = showAside;
const node_async_hooks_1 = require("node:async_hooks");
const DEFAULT_TIMEOUT_MS = 30000;
class DisplayLane {
    constructor(options = {}) {
        /** Key → the end of the last work handed over for it. Never rejects. */
        this.tails = new Map();
        this.running = new node_async_hooks_1.AsyncLocalStorage();
        this.logger = options.logger ?? { warn: () => { } };
        this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    }
    /** Do `work` after everything handed over for `key` before it. Nobody waits; a failure is logged. */
    show(key, what, work, options) {
        this.run(key, what, work, options).catch((error) => {
            this.logger.warn('Display work failed', { key, what, error: error?.message ?? String(error) });
        });
    }
    /** {@link show} for a caller that needs the result: the promise settles with the work. */
    run(key, what, work, options) {
        const from = this.running.getStore();
        for (let outer = from; outer; outer = outer.from) {
            if (!outer.open || outer.key !== key)
                continue;
            const inner = attempt(work);
            outer.inner.push(settled(inner));
            return inner;
        }
        const own = { key, open: true, inner: [], from };
        const start = () => this.running.run(own, () => attempt(work));
        const before = this.tails.get(key);
        const result = before ? before.then(start) : start();
        const over = settled(result);
        const end = (before ?? Promise.resolve()).then(() => this.endOf(own, over, what, options?.timeoutMs ?? this.timeoutMs));
        this.tails.set(key, end);
        void end.then(() => {
            if (this.tails.get(key) === end)
                this.tails.delete(key);
        });
        return result;
    }
    /**
     * Wait until everything handed over — for `key`, or at all — is done, what is handed over meanwhile included.
     * False when `timeoutMs` ran out first.
     */
    async flush(timeoutMs, key) {
        let timer;
        const late = new Promise((resolve) => {
            timer = setTimeout(() => resolve(false), timeoutMs);
        });
        try {
            for (;;) {
                const waiting = key === undefined ? [...this.tails.values()] : [this.tails.get(key)].filter((t) => !!t);
                if (waiting.length === 0)
                    return true;
                const ended = await Promise.race([Promise.all(waiting).then(() => true), late]);
                if (!ended)
                    return false;
            }
        }
        finally {
            clearTimeout(timer);
        }
    }
    /** Settles when the work and what was handed over from inside it are done, or its time is up. */
    async endOf(own, over, what, timeoutMs) {
        let timer;
        const late = new Promise((resolve) => {
            timer = setTimeout(() => resolve('late'), timeoutMs);
            timer.unref?.();
        });
        const all = (async () => {
            await over;
            // Inner work can hand over more.
            for (let i = 0; i < own.inner.length; i++)
                await own.inner[i];
        })();
        if ((await Promise.race([all, late])) === 'late') {
            this.logger.warn('Display work did not end in time — the next one goes on', { key: own.key, what, timeoutMs });
        }
        clearTimeout(timer);
        own.open = false;
    }
}
exports.DisplayLane = DisplayLane;
/** Runs `work` now; a throw is a rejection. */
const attempt = (work) => new Promise((resolve) => resolve(work()));
/**
 * Start something that is only shown and has no line of its own to stand in: it runs now, nobody waits for it, and its
 * failure is logged with `about`.
 */
function showAside(logger, what, work, about = {}) {
    attempt(work).catch((error) => {
        logger.warn('Display step failed', { what, ...about, error: error?.message ?? String(error) });
    });
}
/** The end of `work`, however it ends. Attached at once, so a failure nobody asked about is never unhandled. */
const settled = (work) => work.then(() => undefined, () => undefined);
