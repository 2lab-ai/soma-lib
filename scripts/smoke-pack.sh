#!/bin/bash
# Package-boundary smoke: prove the PACKED tarball works for every consumer
# resolution mode — Node CJS require, tsc moduleResolution:node types, and
# (when bun is on PATH) bun's `bun` export condition. Run by CI and before
# every release. Source-relative vitest greens do NOT cover this.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"

TARBALL=$(npm pack --silent | tail -1)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
echo "smoke dir: $TMP (tarball: $TARBALL)"

mkdir -p "$TMP/consumer"
cd "$TMP/consumer"
cat > package.json <<EOF
{ "name": "smoke-consumer", "private": true, "dependencies": { "soma-lib": "file:$ROOT/$TARBALL" } }
EOF
npm install --no-fund --no-audit --silent

# 1. Node CJS require — every public symbol present and functional.
# The installed package must expose the same runtime exports as the committed
# dist/index.js (catches a `files` / `exports` packing mistake), plus spot
# checks across modules. Validates committed dist/; CI rebuilds and diffs it.
ROOT="$ROOT" node -e '
const l = require("soma-lib");
const assert = require("assert");
const expected = Object.keys(require(process.env.ROOT + "/dist/index.js")).sort();
assert.deepStrictEqual(Object.keys(l).sort(), expected, "packed exports differ from dist/index.js");
for (const k of ["DANGEROUS_RULES","createRuleSet","overridableMatchedRuleIds","overridableRulesByIds","isCrossUserAccess","isSshCommand","matchesCronExpression","createMinuteCronJobFactory","createSessionIdentity","parseSessionKey","clampEffortToSupported","normalizeCatalogEntries","LaneScheduler","DisplayLane","showAside","OnDemandWorker","SYSTEM_CLOCK"]) {
  assert(l[k] !== undefined, "missing export: " + k);
}
assert(l.DANGEROUS_RULES.length >= 14, "catalog too small");
assert(l.isSshCommand("ssh host") === true, "isSshCommand broken");
assert(l.createRuleSet(l.DANGEROUS_RULES).matchRules("kill -9 1").some(r => r.id === "kill"), "canonical matchRules broken");
assert(l.overridableMatchedRuleIds("ssh host").length === 0, "lockdown isolation broken");
const set = l.createRuleSet([{id:"x",label:"x",description:"x",sessionOverridable:false,match:(c)=>c.includes("boom")}]);
assert(set.matchRules("boom")[0].id === "x", "createRuleSet broken");
console.log("node CJS require: OK");
'

# 2. tsc type resolution under moduleResolution:node (soma-work's mode)
cat > check.ts <<'EOF'
import { DANGEROUS_RULES, createRuleSet, type DangerousRule, type DangerousRuleContext, type RuleSet, isCrossUserAccess, isSshCommand, overridableMatchedRuleIds, overridableRulesByIds, DisplayLane, LaneScheduler, OnDemandWorker, type OnDemandWorkerOptions } from 'soma-lib';
import { spawn } from 'node:child_process';
const r: DangerousRule = DANGEROUS_RULES[0]!;
const s: RuleSet = createRuleSet([r]);
const ctx: DangerousRuleContext = { userId: 'U1' };
void [s.matchRules('x', ctx), s.rulesByIds(['kill']), overridableMatchedRuleIds('x'), overridableRulesByIds(['kill']), isCrossUserAccess('x', 'U1'), isSshCommand('x')];
const w: OnDemandWorkerOptions = { spawn: () => spawn('x'), startTimeoutMs: 1, idleMs: 1, retryMs: 1 };
void [new OnDemandWorker(w), new LaneScheduler().run(async () => 1, { lane: 'a' }), new DisplayLane({ logger: console }).flush(1)];
EOF
cat > tsconfig.json <<EOF
{ "compilerOptions": { "target": "ES2020", "module": "commonjs", "moduleResolution": "node", "strict": true, "noEmit": true, "typeRoots": ["$ROOT/node_modules/@types"], "types": ["node"] }, "include": ["check.ts"] }
EOF
"$ROOT/node_modules/.bin/tsc" -p tsconfig.json
echo "tsc moduleResolution:node types: OK"

# 3. bun import via the "bun" export condition (TS source) — when available
if command -v bun >/dev/null 2>&1; then
  bun -e '
import { DANGEROUS_RULES, DisplayLane, LaneScheduler, createRuleSet, isSshCommand } from "soma-lib";
if (DANGEROUS_RULES.length < 14) throw new Error("catalog too small");
if (!isSshCommand("ssh host")) throw new Error("isSshCommand broken");
if (createRuleSet([{id:"x",label:"x",description:"x",sessionOverridable:false,match:(c)=>c.includes("boom")}]).matchRules("boom").length !== 1) throw new Error("createRuleSet broken");
if (await new LaneScheduler().run(async () => 1, { lane: "a" }) !== 1) throw new Error("LaneScheduler broken");
if (await new DisplayLane().run("a", "smoke", () => 1) !== 1) throw new Error("DisplayLane broken");
console.log("bun import: OK");
'
else
  echo "bun not on PATH — skipped (covered locally before release)"
fi

echo "SMOKE PACK: ALL OK"
