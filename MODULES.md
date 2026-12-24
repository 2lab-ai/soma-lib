# Module inventory — read BEFORE adding anything

Single source of truth for what already lives in soma-lib. **Before creating a
new module you MUST read this file and decide: extend an existing module, or
add a new one — and record that decision in the new entry.** CI
(`scripts/check-module-inventory.sh`) fails any module directory that has no
entry here, so the check cannot be skipped silently.

Entry contract: every directory directly under `src/domain/`, `src/ports/`,
`src/adapters/` gets one `### `-heading entry with the four fields below.
"Covers / Does NOT cover" is what makes the next dedup decision cheap — write
it for the reader who is about to duplicate you.

---

### src/domain/command-safety

- **Purpose**: classify shell commands as dangerous — pure rule catalog +
  matching engine. Policy (deny vs ask vs log) stays in the apps.
- **Covers**: canonical `DANGEROUS_RULES` catalog; `createRuleSet()` engine for
  project-specific catalogs; lockdown vs session-overridable split; standalone
  matchers `isCrossUserAccess` (per-user /tmp isolation), `isSshCommand`;
  `EXECUTION_DISPATCH_RULES` named subset (curl|sh interpreter-pipe family,
  Step 2 promotion from soma — overridable in the canonical ask flow, consumed
  as hard-deny by soma).
- **Does NOT cover**: path allowlisting (`isPathAllowed` — app-side, future
  port candidate), rate limiting, chat authorization, tool-input validation
  beyond Bash commands, soma's substring `BLOCKED_PATTERNS` (personal-policy
  hard-denies, stay app-side).
- **Overlap decision** (2026-08-21): new module — first extraction, no prior
  soma-lib code existed. Origin: soma-work `somalib/permission/dangerous-rules.ts`
  (moved verbatim); soma `BLOCKED_*` re-expressed on the shared engine.
  Keywords: dangerous command, blocked pattern, command safety, permission,
  bash filter, security rules.
- **Overlap decision** (2026-08-21, Step 2): EXTENDED this module rather than
  adding a new one — the execution-dispatch family is the same domain
  (command-danger classification); compared against `DANGEROUS_RULES` (no id
  or matcher overlap) before promotion from soma `BLOCKED_EXECUTION_RULES`
  (moved verbatim, ids preserved).

### src/domain/cron-expression

- **Purpose**: 5-field cron expression semantics — match against a Date (UTC)
  and validate expression/name syntax. Pure functions, no scheduling.
- **Covers**: `matchesCronExpression` (numbers, `*`, lists, ranges, steps;
  UTC evaluation; dow 0===7 Sunday), `isValidCronExpression` (syntax + range +
  zero-step + reversed-range rejection), `isValidCronName`.
- **Does NOT cover**: scheduling policy (polling loops, timers, dedup,
  misfire/catch-up), job models (CronJob stays in soma-work; cron.yaml schema
  stays in soma), next-run computation (nothing needs it yet), storage
  (CronStorage adapter stays app-side until a JobStore port exists).
- **Overlap decision** (2026-08-21, Step 3): new module — compared against
  `command-safety` (disjoint domain: time semantics vs command classification).
  Origin: soma-work `somalib/cron/cron-storage.ts` hand-rolled engine (moved
  verbatim; only `as string` casts added for this repo's
  noUncheckedIndexedAccess). soma's counterpart is the external `croner`
  package — migrating soma's scheduler onto this engine is a deliberate
  backlog step, not part of this extraction.
  Keywords: cron, schedule, expression, crontab, 5-field, match, validate,
  every minute, UTC.

### src/ports/cron-scheduling

- **Purpose**: the contract by which an app hands recurring work to a
  scheduler — `CronJobFactory(expression, onTick) → CronJobHandle {stop,
  nextRun}` + injectable `CronTimers`.
- **Covers**: the type contract only (creation-time throw on invalid
  expression is part of the contract).
- **Does NOT cover**: any implementation (see adapters), job persistence,
  run-request lifecycle, catch-up policy.
- **Overlap decision** (2026-08-21, Step 3b): new module — first ports-layer
  entry; formalizes the injection seam soma's scheduler already had
  (`SchedulerServiceDependencies.createCronJob`, previously satisfied by
  croner). Keywords: port, scheduler, factory, job handle, timers.

### src/adapters/minute-cron-job

- **Purpose**: croner-free `CronJobFactory` implementation over
  `domain/cron-expression` — polls (default 20s), fires at most once per
  matching calendar minute, `nextRun()` via bounded forward scan.
- **Covers**: wall-clock modes 'local' (croner parity — soma cron.yaml) and
  'utc' (soma-work model); creation-time validation; onTickError isolation;
  injectable timers/clock for tests.
- **Does NOT cover**: seconds-precision firing, 6-field/named/alias
  expressions, vixie dom/dow OR-combination (engine ANDs all fields), missed-
  minute catch-up after process sleep.
- **Overlap decision** (2026-08-21, Step 3b): new module — first
  adapters-layer entry; compared against `domain/cron-expression` (this is
  its consumer, not a duplicate) and soma-work's CronScheduler tick loop
  (storage-driven multi-job loop — candidate to adopt this adapter later,
  noted in ROADMAP backlog). Keywords: croner replacement, polling scheduler,
  minute dedup, wall clock, timezone, nextRun.

### src/adapters/lane-scheduler

- **Purpose**: a rate-limited queue for calls to one remote service, such as a
  chat API. Calls overlap; only what has to stay in order waits.
- **Covers**: `LaneScheduler` — `run(execute, {lane, latest, priority,
  group})` and `idle(timeoutMs)`. Order within a lane, a `latest` call that
  replaces an older one still waiting, priority with every fourth slot kept
  for ordinary calls, an overall token bucket + `minInterval` + `maxInFlight`,
  a refused call tried again while only its group pauses, a full queue that
  drops the oldest ordinary call, a call without an answer that holds its lane
  for `maxHoldMs` at most. Each call runs in its caller's async context.
- **Does NOT cover**: reading a service's "too many calls" answer (the app
  passes `retryAfterMs`), which calls share a lane or a group, refusing people
  who send too much (soma's per-user `RateLimiter`: it answers yes or no and
  queues nothing), order for work that is more than one call
  (`display-lane`), keeping calls across a restart.
- **Overlap decision** (2026-12-25, Step 5b): new module — nothing in the lib
  queues calls. Compared against `minute-cron-job` (decides when recurring
  work is due, not how fast calls may go out) and `display-lane` (order only:
  no rate, no retry, no replacing). Origin: soma-work
  `packages/common/src/lane-scheduler.ts` (moved verbatim). soma's counterpart
  is the throttler package on its Telegram client plus one wait-and-retry
  after a 429; moving soma onto this module is its own step.
  Keywords: rate limit, 429, retry after, token bucket, queue, lane, priority,
  coalesce, debounce edits, throttle, max in flight.

### src/adapters/display-lane

- **Purpose**: work that only shows something (a reaction, a status line), done
  in order per key while its caller goes on at once.
- **Covers**: `DisplayLane` — `show` (nobody waits, a failure is logged),
  `run` (the same place in line, for a caller that needs the result), `flush`;
  a hung step that holds its key for `timeoutMs` at most; work handed over from
  inside work of the same key runs inside it instead of waiting for itself.
  `showAside` for a single step with no line of its own.
- **Does NOT cover**: rate limits, retries and replacing older calls
  (`lane-scheduler`), logging (the app passes a logger with `warn`; a
  `DisplayLane` without one is silent), keeping work across a restart.
- **Overlap decision** (2026-12-25, Step 5b): new module — compared against
  `lane-scheduler`, which also keeps order per key. Kept apart: that one spaces
  out single calls and tries them again, this one orders pieces of work that
  may make several calls and must not wait for themselves; soma-work uses both,
  this one on top. Origin: soma-work `packages/common/src/display-lane.ts`
  (moved; its default logger became an optional one). soma drops such work with
  `.catch(() => {})`, without order or a log; its query queue in the session
  waits for each result, a different purpose.
  Keywords: fire and forget, ordered, per key, serial queue, promise chain,
  reaction, status message, flush, async context, re-entrant.

### src/adapters/on-demand-worker

- **Purpose**: a child process that runs only while it is used, for work that
  needs a lot of memory now and then (a loaded model).
- **Covers**: `OnDemandWorker` — start on the first request or by `start()`,
  one request at a time over JSON lines, a time limit per request and for the
  start, SIGKILL after `idleMs` without a request, the next start only once the
  last process is gone, a failed start remembered for `retryMs`, `status()`,
  `fail()`, `close()`; the `WorkerClock` seam for tests and its default,
  `SYSTEM_CLOCK`.
- **Does NOT cover**: spawning (the app passes `spawn` and reads the process's
  stderr), what the requests mean, more than one process or request at a time,
  a program that runs once and ends (soma's audio conversion), a service that
  always runs.
- **Overlap decision** (2026-12-25, Step 5b): new module — the first here that
  handles a process; nothing in the lib to extend. `cron-scheduling`'s
  `CronTimers` is a repeating timer, `WorkerClock` a one-shot timer with a
  clock, so neither replaces the other. Origin: soma-work
  `packages/common/src/on-demand-worker.ts` (moved verbatim). soma has no
  counterpart: it asks a running server for its transcriptions.
  Keywords: child process, subprocess, spawn, idle timeout, lazy start, JSON
  lines, stdin, stdout, model server, memory, SIGKILL.

### src/domain/session-state

- **Purpose**: pure state machine for an agent chat session's runtime — the
  `ActivityState`/`QueryState` algebra with stop/interrupt flags and a
  generation counter for stale-callback fencing.
- **Covers**: `SessionRuntimeState` + every transition (`startProcessing`,
  `startQuery`, `completeQuery`, `finalizeQuery`, stop-request variants,
  interrupt begin/end/consume, generation increment) and the
  `isQueryRunning`/`isQueryProcessing` predicates; the shared
  `ActivityState` vocabulary ('idle' | 'working' | 'waiting').
- **Does NOT cover**: the session object itself (stores, serialization,
  session keys, thread/workdir wiring), soma-work's SessionRegistry
  persistence policy (idle-only saves), any UI state.
- **Overlap decision** (2026-08-22, Step 4a): new module — compared against
  existing domains (disjoint: command classification / time semantics vs
  session lifecycle). Origin: soma `src/core/session/state-machine.ts`
  (moved verbatim; soma-originated → Rinaldi MIT attribution added to
  LICENSE). soma-work counterpart is the identical `ActivityState` union in
  `src/types.ts` (adopts the shared type this step; its ad-hoc registry
  transitions are a later sub-step). Keywords: session, state machine,
  activity state, query state, interrupt, stop request, generation, idle,
  working, waiting.

### src/domain/session-identity

- **Purpose**: session identity model — branded (tenantId, channelId,
  threadId) triplet with two canonical encodings: session key
  `tenant:channel:thread` and storage partition `tenant/channel/thread`;
  symmetric build/parse with machine-readable invariant errors.
- **Covers**: branded id types + `to*Id` validators (empty / separator
  rejection), `createSessionIdentity`, `buildSessionKey(/FromInput)`,
  `parseSessionKey`, `buildStoragePartitionKey`,
  `parseStoragePartitionKey`, `SessionIdentityInvariantError` (coded).
  (0.8.0 removed the never-adopted `buildStoragePartitionKeyFromInput`,
  `SESSION_KEY_FORMAT`/`STORAGE_PARTITION_FORMAT` and the `sessionKeyContract`
  object — no consumer referenced them outside re-export lines.)
- **Does NOT cover**: soma's Telegram delivery policy
  (`resolveSendFileChatId`) and scheduler tenant convention
  (`SCHEDULER_TENANT_ID`) — app-side; soma's on-disk `serializeSessionData`
  (app persistence glue); soma-work's legacy `channel-threadTs` key (ad hoc
  in SessionRegistry — adopting this model there = persisted-key migration,
  ROADMAP backlog).
- **Overlap decision** (2026-08-22, Step 4b): new module — compared against
  `session-state` (same session domain family but disjoint concern: identity
  vs runtime algebra; kept separate so soma-work can adopt identity without
  the state machine and vice versa). Origin: soma
  `src/core/routing/session-key.ts` generic portion (moved verbatim;
  soma-originated → Rinaldi attribution already in LICENSE). Keywords:
  session key, tenant, channel, thread, identity, storage partition, branded
  type, parse, invariant.

### src/domain/model-effort

- **Purpose**: the reasoning-effort vocabulary — canonical level set +
  ordering, the SDK-accepted subset, input normalization, and the clamp rule
  applied when a model does not offer a requested level.
- **Covers**: `EFFORT_LEVELS` (low…ultra, then `persistent`) / `SDK_EFFORT_LEVELS` (low…max,
  what Claude Code `--effort` accepts), `EffortLevel`/`SdkEffortLevel`,
  `isEffortLevel`/`isSdkEffortLevel`, `normalizeEffortInput`, `effortRank`,
  `compareEffort`, `rankSupportedEfforts`, `clampEffortToSupported(menu,
  effort)`.
- **Does NOT cover**: which levels a given model supports (that is catalog
  state — each app's catalog store answers `getEffortsFor(model)`), how an
  out-of-SDK level (`ultra`) is transported to the API (app/provider-adapter
  concern — llmux takes `persistent` in its `x-llmux-effort` header), per-user/per-context persistence of a chosen level, thinking-token
  budgets (soma's legacy `REASONING_TOKENS`, retired in favour of levels).
- **Overlap decision** (2026-09-28, Step 5a): new module — compared against
  every existing domain (disjoint: command/time/session concerns). Origin:
  soma-work `src/model-catalog.ts` `CANONICAL_EFFORT_ORDER` +
  `clampEffortToModel` (semantics moved verbatim, catalog singleton
  parameterized away) and `src/user-settings-store.ts` `EFFORT_LEVELS`;
  soma had no level vocabulary (token budgets) and adopts this one. Keywords:
  effort, reasoning effort, xhigh, max, ultra, persistent, clamp, output_config.
  2026-12-14: extended (not a new module) with `persistent`, Codex's persistent
  mode on llmux `gpt-6.3-astra` — the same vocabulary, one more level.

### src/domain/model-catalog

- **Purpose**: the normalized shape of one llmux `/llmux/models` row
  (`CatalogModel`) and the defensive wire/snapshot → row normalizer.
- **Covers**: `CatalogModel` (id, name, group, efforts, aliases, maxContext),
  `normalizeCatalogEntries(raw, {fallbackGroup})` — trims, lowercases the
  list fields, accepts both `max_context` and `maxContext`, drops id-less
  rows, dedupes ids case-insensitively.
- **Does NOT cover**: the catalog store (fetch cadence, cooldowns, snapshot
  file, in-flight dedup), menu policy (soma's "shorthand means 1M" hiding,
  static-roster floors), alias resolution, context-window workarounds — all
  app-side runtime policy.
- **Overlap decision** (2026-09-28, Step 5a): new module — kept separate from
  `model-effort` (a row is data; effort is a vocabulary with an ordering —
  soma-work's user-settings layer needs the latter without the former).
  Origin: the two near-identical `normalizeEntries` functions in soma
  `src/config/model-catalog.ts` and soma-work `src/model-catalog.ts` (only
  difference — soma infers a group from the id prefix — became the
  `fallbackGroup` option). Keywords: llmux, model catalog, /llmux/models,
  max_context, efforts, aliases, snapshot, normalize.
