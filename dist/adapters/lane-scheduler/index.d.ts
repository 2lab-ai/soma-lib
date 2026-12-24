export interface LaneSchedulerOptions {
    /** Calls that may start at once after a quiet time. */
    bucketSize: number;
    /** Calls per second after that. */
    refillRate: number;
    /** Least time between two starts, in ms. */
    minInterval: number;
    /** Calls that may wait. One more drops the oldest ordinary one. */
    maxQueueSize: number;
    /** Calls that may run at once. */
    maxInFlight: number;
    /** How long a call without an answer keeps others waiting, in ms. */
    maxHoldMs: number;
    /**
     * Whether a failed call is tried again, in its own place: how long the service asks its group to wait, in ms, when
     * `error` is its "too many calls"; 0 to try again at once; undefined when the call failed.
     */
    retryAfterMs?: (error: unknown) => number | undefined;
    /** What a dropped call is rejected with. */
    overflowError?: () => Error;
    onEvent?: (event: LaneSchedulerEvent) => void;
}
export type LaneSchedulerEvent = {
    type: 'waiting-for-token';
    waitMs: number;
    waiting: number;
} | {
    type: 'rate-limited';
    group: string;
    waitMs: number;
} | {
    type: 'dropped';
    waiting: number;
};
export interface LaneCallOptions {
    lane?: string;
    latest?: string;
    priority?: boolean;
    group?: string;
}
export declare class LaneScheduler {
    private readonly options;
    /** The priority calls, then the ordinary ones; within each, the order they arrived in. */
    private queue;
    private inFlight;
    private readonly busyLanes;
    /** `latest` key → the newest call with it that runs. */
    private readonly newestRunning;
    /** Group → when its calls may go on. */
    private readonly pausedGroups;
    private tokens;
    private clock;
    private refilledAt;
    private lastStart;
    /** Priority calls started in a row while an ordinary one could have run. */
    private priorityBurst;
    private wake;
    private idleWaiters;
    constructor(options?: Partial<LaneSchedulerOptions>);
    run<T>(execute: () => Promise<T>, call?: LaneCallOptions): Promise<T>;
    /** The time in ms, which goes on when the system's clock is set back. */
    private now;
    /** A listener only watches: one that throws does not stop the calls. */
    private tell;
    /**
     * Settles true once nothing waits or runs, or false after `timeoutMs`. A call without an answer for `maxHoldMs` counts
     * as over: a shutdown does not wait for what nobody has answered that long.
     */
    idle(timeoutMs: number): Promise<boolean>;
    private waitingFor;
    private firstOrdinary;
    private insert;
    /** A call that already had its turn goes to the front: of the priority calls when one of its lane waits there. */
    private insertAgain;
    private dropOldest;
    /** The next call that may run now: its lane is free, nothing before it in the queue is of that lane, its group is not paused. */
    private next;
    private pump;
    private msToNextStart;
    private start;
    private failed;
    /** A call without a group pauses the calls without one. */
    private pause;
}
