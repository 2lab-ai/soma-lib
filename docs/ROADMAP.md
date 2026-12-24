# soma ⊕ soma-work convergence roadmap

Goal: converge soma (Telegram/Slack personal bot, bun) and soma-work (Slack work
harness, npm) on a shared hexagonal core. End state: both apps are **glue code**
(config + adapter wiring) over soma-lib; then — and only then — decide whether
to physically merge the repos.

## Operating principles

1. **One module per step.** Each step extracts exactly one domain (or port)
   into soma-lib, ships a tagged release, and switches BOTH consumers (or one,
   when the domain exists only in one — the other adopts when its counterpart
   feature lands).
2. **Behavior-preserving.** Extraction is a move, not a redesign. Existing test
   suites in both apps are the receipt; rule/semantics merges are their own
   later steps, never smuggled into an extraction step.
3. **Strangler pattern.** The old path keeps working until the new one is
   proven (re-export shims are fine and expected).
4. **Plan one step ahead only.** The backlog below is a candidate list with a
   suggested order, re-evaluated after every step — NOT a committed design.
   Detailed design happens per-step, when the step starts.
5. Each step's receipt: soma-lib `npm run check` green + both consumers' own
   gates green (`bun test`/typecheck for soma, `npm run lint && npm test` for
   soma-work) + external review.
6. **License provenance.** soma derives from Fabrizio Rinaldi's MIT
   claude-telegram-bot — any future extraction of soma-originated code into
   soma-lib must carry his MIT attribution alongside ours. Step 1 code is
   soma-work-originated (2lab.ai).
7. **Update-vs-new gate.** Before any module is added, the extraction protocol
   in CLAUDE.md runs: read MODULES.md, search for overlap, decide
   extend-vs-new, record the decision in the module's MODULES.md entry. CI
   enforces entry presence + the Overlap decision field
   (`scripts/check-module-inventory.sh`) — near-duplicate modules must not
   accumulate.

## Step log

### Step 1 — command-safety domain ✅ (2026-08-21, v0.1.0)

- Extracted soma-work `somalib/permission/dangerous-rules.ts` verbatim as
  `src/domain/command-safety` (canonical catalog + engine), plus
  `createRuleSet()` so apps can run project-specific catalogs on the same
  engine and inherit the lockdown-isolation invariant.
- soma-work: `somalib/permission/dangerous-rules.ts` became a thin re-export of
  `soma-lib` — zero call-site changes (everything already flowed through it).
- soma: `BLOCKED_PATTERNS` / `BLOCKED_EXECUTION_RULES` re-expressed as
  `DangerousRule[]`; `checkCommandSafety` now runs on the shared engine via
  `createRuleSet`. Deny reasons preserved verbatim (existing security tests are
  the receipt). Catalog contents unchanged on both sides.
- Packaging decision: release-tarball dependency over HTTPS (not `git:`) — see
  README §Consuming for the gitconfig-insteadOf rationale.

### Step 2 — catalog merge: execution-dispatch promotion ✅ (2026-08-21, v0.2.0)

Per-rule decisions:

- **Promoted**: soma's 7 execution-dispatch rules (`pipe-to-interpreter`,
  `pipe-to-path-interpreter`, `pipe-to-busybox`, `process-substitution`,
  `source-dot-substitution`, `xargs-to-interpreter`,
  `env-wrapped-interpreter`) moved verbatim into the canonical catalog as
  `sessionOverridable: true` — soma-work's bypass escalation now ASKS on
  curl|sh-style dispatch instead of sailing through; legitimate installer
  pipes can be approved or session-disabled.
- **Not adopted**: canonical kill/reboot/rm family stays out of soma's
  hard-deny set — those semantics are only safe as ask-rules (soma has no ask
  flow; hard-denying `kill` would break personal-bot workflows).
- **Deduped**: soma deletes its local `BLOCKED_EXECUTION_RULES` regex
  definitions and consumes `EXECUTION_DISPATCH_RULES` (hard-deny policy and
  deny-reason strings preserved). `BLOCKED_PATTERNS` substring denies stay
  app-side (personal policy).

### Step 3 — cron-expression domain ✅ (2026-08-21, v0.3.0)

- Extracted soma-work's hand-rolled 5-field engine (`matchesCronExpression`,
  `isValidCronExpression`, `isValidCronName`) verbatim as
  `src/domain/cron-expression` — UTC semantics and the B1 timezone test
  family preserved. soma-work's `somalib/cron/cron-storage.ts` became a
  re-export for these three (storage adapter + job model stay app-side).
- Scope deliberately narrow: soma still schedules with `croner` (timer-based).
  Migrating soma's scheduler onto the shared engine = separate backlog item
  (behavior change: croner's syntax surface ≠ this engine's; needs its own
  per-feature review like Step 2's catalog merge).
- **v0.3.1 behavior fix** (dual-review catch): the origin engine aliased
  Sunday 0===7 for exact numbers only — `5-7` / `5-7/1` silently skipped
  Sunday, diverging from standard cron. Sunday is now evaluated under both
  aliases at the field level. Deliberate, documented deviation from the
  extraction-is-a-move rule; pinned by range/step/list alias tests, and the
  test runner is pinned to TZ=Asia/Seoul so the UTC contract is exercised
  under a non-UTC process timezone.

### Step 3b — soma scheduler onto the shared engine ✅ (2026-08-21, v0.4.0)

First ports/adapters-layer entries:

- `ports/cron-scheduling` formalizes the seam soma already injected
  (`createCronJob(expr, onTick) → {stop, nextRun}`); creation-time throw on
  invalid expressions is part of the contract.
- `adapters/minute-cron-job` implements it croner-free over the shared
  engine: 20s poll, at-most-once-per-matching-minute (soma-work's dedup
  model), bounded forward scan for `nextRun()`, `onTickError` isolation, and
  wall-clock modes — **'local' default for croner parity** (soma cron.yaml
  reads "0 9 * * *" as 9am host-local), 'utc' for the soma-work model.
- soma swaps its default factory to the adapter and drops the croner
  dependency. Documented divergences from croner: sub-minute firing time
  (within the minute, not second 0), 5-field numeric only (stricter
  validation), dom/dow ANDed (no vixie OR).
- **v0.4.1 contract rework** (dual-review catch): scheduling state collapsed
  to a single epoch-minute cursor — creation minute suppressed (restart
  cannot double-fire; croner second-0 parity), exactly-once per epoch minute,
  best-effort no-catch-up on poll stalls, `nextRun()` derived from the same
  cursor (reports a pending current-minute fire; never advertises a
  suppressed one). DST policy defined and tested with an injectable
  timezone-offset source: fall-back repeated labels fire once per epoch
  minute (twice per label), spring-forward nonexistent labels skip. Options
  validated at factory creation; port's nextRun() null semantics now include
  the scan horizon.
- 3c note: `matchesCronExpression`-based fire policy in soma-work's
  CronScheduler tick loop is now a candidate to adopt this adapter/portfolio
  later; its storage-driven multi-job loop stays app-side until a JobStore
  port exists.

### Step 4a — session-state domain ✅ (2026-08-22, v0.5.0)

- Extracted soma's session state machine verbatim as
  `src/domain/session-state` (pure transition algebra: ActivityState +
  QueryState, stop/interrupt flags, generation fencing). soma's
  `state-machine.ts` became a re-export; its own suite now exercises the
  shared implementation.
- soma-work adopts the shared `ActivityState` TYPE (its `src/types.ts` union
  was literally identical) — type-level convergence, zero behavior change.
  Migrating SessionRegistry's ad-hoc activity transitions onto the shared
  algebra is sub-step 4b+ (needs its own design: persistence policy couples
  state changes to disk I/O).
- First soma-originated extraction → Rinaldi MIT attribution appended to
  LICENSE (roadmap principle 6).

### Step 4b — session-identity domain ✅ (2026-08-22, v0.6.0)

- Extracted the generic portion of soma's `session-key.ts` verbatim as
  `src/domain/session-identity` (branded triplet, key/partition
  encode/decode, coded invariant errors). soma's file became a re-export
  plus its two app-side pieces (`SCHEDULER_TENANT_ID`, Telegram
  `resolveSendFileChatId`).
- soma-work NOT switched: its key is `channel-threadTs` (no tenant, ad hoc)
  — adopting the shared identity model means migrating persisted session
  keys; recorded as a deliberate backlog item (4d) with that migration
  concern, not smuggled in.

### Step 4d — soma-work session keys onto the shared identity model ✅ (2026-08-22)

- soma-work's ad-hoc `<channel>-<threadTs|direct>` session key becomes
  `work:<channel>:<threadTs|direct>` via the shared `domain/session-identity`
  (tenant = `work`; dep bump v0.5.0 → v0.6.0). New app-side
  `src/session-identity.ts` is the single construction source; the four
  inline format duplicates (registry ×2, cron scheduler, metrics emitter,
  dashboard) now route through it.
- Migration model, both persistence surfaces: **sessions.json** — the loader
  derives map keys from persisted channel/thread fields (never trusts
  `serialized.key`), so old files migrate automatically; **Slack action
  payloads** — pre-deploy buttons carry old keys, every public by-key
  registry entry normalizes them.
- Dual-review round 1 caught 3 real defects, all fixed: rollback safety
  (persisted `key` field stays in LEGACY form — its only consumer is a
  rolled-back pre-4d binary; the new loader ignores it), corrupt-record
  quarantine in loadSessions (one bad record no longer aborts the rest),
  and metrics normalize-on-read (a session spanning the deploy no longer
  splits into two report rows).
- Thread aggregation switched from key-equality to field matching — the
  shared builder rejects separator characters, and aggregation must stay
  total over hostile data (pinned by the dashboard hostile-key test).

### Step 5a — model effort vocabulary + catalog row shape ✅ (2026-09-28, v0.7.0)

- Trigger: soma's `/model` menu still offered a thinking-token budget
  (`REASONING_TOKENS`) while soma-work already selected named effort levels
  and clamped them to the llmux catalog menu. Same concept, two vocabularies.
- `src/domain/model-effort`: `EFFORT_LEVELS` (low…ultra), `SDK_EFFORT_LEVELS`
  (low…max — what `claude --effort` accepts; `ultra` is llmux/codex-only and
  needs a body override), `clampEffortToSupported` (soma-work's
  `clampEffortToModel` semantics, catalog singleton parameterized away),
  `normalizeEffortInput`, ordering helpers.
- `src/domain/model-catalog`: `CatalogModel` + `normalizeCatalogEntries` — the
  two apps' byte-near-identical wire/snapshot normalizers, unified (soma's
  id-prefix group inference became the `fallbackGroup` option).
- Consumers: soma adopts levels end-to-end (config, Telegram menu, SDK
  options); soma-work re-exports its `CANONICAL_EFFORT_ORDER` /
  `clampEffortToModel` / `normalizeEntries` from here (zero call-site
  changes).

### Step 5b — outgoing calls and an on-demand process (2026-12-25, v0.10.0)

- Three adapters moved from soma-work with their tests: `lane-scheduler` (a
  rate-limited queue whose calls overlap), `display-lane` (work that only shows
  something, in order per key) and `on-demand-worker` (a child process that
  runs only while it is used). One release for three modules, against
  principle 1: each exists in one app only, so there is nothing to merge.
- One change of behavior: `DisplayLane` no longer makes its own logger. An app
  that wants to hear of failures passes one.
- They are adapters because of what they use (timers, async_hooks, readline, a
  child process), not because they implement a port; the README's layer table
  says so now. The library compiles against Node's types from here on, and
  `OnDemandWorkerOptions` names Node's `ChildProcess`, so a TypeScript consumer
  needs `@types/node`.
- Their tests pass on node and on the bun runtime
  (`bun --bun node_modules/vitest/vitest.mjs run`). `bun test` cannot run them:
  it lacks vitest's async fake timers, and its `expect().rejects` blocks until
  the promise settles.
- Moved as found, for a later step:
  - `LaneScheduler` reads the wall clock: set back by a minute, it starts no
    call for a minute.
  - An `onEvent` that throws leaves the refused call's lane held until
    `maxHoldMs` and rejects a promise nobody handles.
  - `OnDemandWorker.close()`, called by the app's own `exit` listener of a
    process that a waiting request wants replaced, does not stop the new one
    from starting.
- Consumers: soma-work switches its imports after the release. soma adopts them
  when it changes how it calls Telegram; that is a change of behavior there.

## Candidate backlog (suggested order — re-evaluate each step)

3c. **cron job/scheduling ports, continued** — `JobStore` port (soma-work
   CronStorage JSON vs soma cron.yaml), run-request lifecycle domain
   (dedup-by-minute records, misfire/catch-up policy); soma-work CronScheduler
   adoption of `adapters/minute-cron-job`. Thin on its own — bundle with the
   next cron-adjacent need.
4e. **SessionRegistry transitions onto the shared algebra** — soma-work's
   ad-hoc `activityState` mutations adopt `domain/session-state` transitions.
   Needs its own design: persistence policy (idle-only saves) couples state
   changes to disk I/O.
   (4c "session store/serialization" was DELETED as a standalone step,
   2026-08-22: measured overlap is nil — soma's `serializeSessionData` is
   23 lines of app glue, soma-work's `SerializedSession` is a different
   shape entirely. Absorbed into 4d/4e where relevant.)
5. **provider orchestration ports** — soma `src/providers/*` (claude/codex
   adapters, retry policy, error normalizer) vs soma-work claude-handler. Port:
   `EngineAdapter`; domain: retry/error policy.
6. **chat formatting domain** — markdown → platform-chunked messages (soma
   `formatting.ts` vs soma-work `src/format/*`). Domain: chunking/split rules;
   adapters: Slack mrkdwn vs Telegram HTML.
7. **memory/model-commands** — soma-work `somalib/model-commands/*` vs soma
   counterparts (hierarchical memory exists in both).
8. **config semantics** — env substitution, allowed-paths policy as a shared
   port.

Final step: apps reduced to composition roots → revisit "merge the repos into
one" with evidence about what actually remains.

## Consumption / release contract

- Version = git tag `vX.Y.Z` + GitHub Release with `npm pack` tarball asset.
- Consumers pin the release-asset URL in `dependencies` (lockfile integrity
  pins the hash). Upgrades are explicit URL bumps reviewed like any PR.
- `dist/` committed; consumers never build soma-lib at install time.
