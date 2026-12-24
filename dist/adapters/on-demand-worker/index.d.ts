/**
 * OnDemandWorker — a child process that runs only while it is used, for work that needs a lot of memory now and then
 * (a loaded model). It starts on the first request, serves one request at a time, and is stopped after a while without
 * one: its memory goes back to the OS. The next request starts it again.
 *
 * The process speaks JSON lines:
 *   ← {"type":"ready", …}              its first line, once it can take requests
 *   ← {"type":"error","error":"…"}     as its first line: it cannot start; as an answer: that request failed
 *   → a request  ← its answer          one line each
 *
 * It keeps nothing between requests, so it is stopped with SIGKILL. When the host itself dies, it reads the end of
 * its stdin and must exit.
 */
import type { ChildProcess } from 'node:child_process';
export type WorkerMessage = Record<string, unknown>;
export type WorkerStatus = 
/** Not running; the next request starts it. error: why the last start failed, until one succeeds. */
{
    state: 'stopped';
    error?: string;
} | {
    state: 'starting';
} | {
    state: 'up';
    ready: WorkerMessage;
}
/** The last start failed and it is too soon for another: requests get this error. */
 | {
    state: 'failed';
    error: string;
} | {
    state: 'closed';
};
/** Time and timers — a fake one in tests. */
export interface WorkerClock {
    now(): number;
    /** Calls fn once, ms from now, unless the returned function is called first. */
    after(ms: number, fn: () => void): () => void;
}
export interface OnDemandWorkerOptions {
    /** Starts the process (stdin and stdout piped; its stderr is the caller's to read). A throw is a failed start. */
    spawn: () => ChildProcess;
    /** The message for a process that could not be run at all. Default: the error's own. */
    spawnError?: (error: Error) => string;
    /** Longest wait for its "ready". */
    startTimeoutMs: number;
    /** Stopped after this long without a request; 0, or longer than a timer can run (24.8 days), keeps it running. */
    idleMs: number;
    /** After a failed start, requests get its error for this long; the one after that tries again. */
    retryMs: number;
    /** What happens to the process, for the log. */
    log?: (event: string) => void;
    clock?: WorkerClock;
}
/** Its timers never keep the host process alive. */
export declare const SYSTEM_CLOCK: WorkerClock;
export declare class OnDemandWorker {
    private readonly options;
    private readonly clock;
    /** The process, from its spawn until it is given up on. */
    private child;
    /** Its "ready" message, while it is up. */
    private ready;
    private starting;
    private failure;
    /** A process that was killed and is not gone yet. */
    private leaving;
    /** Whoever waits for the process's next line: its start, or the request it is working on. */
    private waiter;
    /** Requests wait their turn. */
    private tail;
    /** Requests pending or queued. */
    private open;
    private cancelIdle;
    private closed;
    constructor(options: OnDemandWorkerOptions);
    status(): WorkerStatus;
    /** Starts it if it is not running — ahead of a request, so that one does not wait. Counts as use. */
    start(): Promise<void>;
    /**
     * Sends a request when its turn comes, starting the process if needed, and resolves with the answer. timeoutMs
     * counts from the sending: neither the queue nor the start uses it up. A request whose signal is aborted before it is
     * sent is dropped.
     */
    request(message: object, opts: {
        timeoutMs: number;
        signal?: AbortSignal;
    }): Promise<WorkerMessage>;
    /** Marks a start as failed without trying one: the caller found out it cannot work. Ignored while it runs. */
    fail(error: string): void;
    /** Stops it for good. Whoever still waits is told. */
    close(): void;
    private launch;
    /** The next process needs the memory the last one holds until it is gone. */
    private lastOneGone;
    /** Waits for settle(), or until drop() — which the time limit calls. */
    private wait;
    private settle;
    private read;
    /** Lets the process go, for whatever reason: killed if it still runs; whoever waits for something gets the reason. */
    private drop;
    private countIdle;
}
