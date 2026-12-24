/**
 * Work that only shows something, done in order without anyone waiting for it.
 *
 * A turn waits for what the model needs or for what decides whether it may run. Everything else — a reaction, a
 * status line, the message that says a turn ended — is handed to the lane: work of one key runs one at a time in the
 * order it was handed over, keys do not wait for each other, and the caller goes on at once.
 *
 * - `show` never throws and never rejects; a failure is logged. `run` is the same work for a caller that needs its
 *   result (the ts of a message it just posted).
 * - Work starts in the same tick when nothing of its key is waiting, and in the async context it was handed over in.
 * - Work that never ends holds its key for `timeoutMs`, then the next one runs. What it was doing goes on.
 * - Work handed over from inside work of the same key runs there and then: it belongs to that work, and waiting in
 *   line would be waiting for itself. The next work starts after both.
 */
export interface DisplayLaneOptions {
    /** Gets what failed and what ran out of time. Without one, nobody hears of either. */
    logger?: {
        warn(message: string, data?: unknown): void;
    };
    /** How long one piece of work may hold its key (default 30 s). */
    timeoutMs?: number;
}
export interface DisplayWorkOptions {
    timeoutMs?: number;
}
export declare class DisplayLane {
    private readonly logger;
    private readonly timeoutMs;
    /** Key → the end of the last work handed over for it. Never rejects. */
    private readonly tails;
    private readonly running;
    constructor(options?: DisplayLaneOptions);
    /** Do `work` after everything handed over for `key` before it. Nobody waits; a failure is logged. */
    show(key: string, what: string, work: () => unknown, options?: DisplayWorkOptions): void;
    /** {@link show} for a caller that needs the result: the promise settles with the work. */
    run<T>(key: string, what: string, work: () => T | Promise<T>, options?: DisplayWorkOptions): Promise<T>;
    /**
     * Wait until everything handed over — for `key`, or at all — is done, what is handed over meanwhile included.
     * False when `timeoutMs` ran out first.
     */
    flush(timeoutMs: number, key?: string): Promise<boolean>;
    /** Settles when the work and what was handed over from inside it are done, or its time is up. */
    private endOf;
}
/**
 * Start something that is only shown and has no line of its own to stand in: it runs now, nobody waits for it, and its
 * failure is logged with `about`.
 */
export declare function showAside(logger: {
    warn(message: string, data?: unknown): void;
}, what: string, work: () => unknown, about?: Record<string, unknown>): void;
