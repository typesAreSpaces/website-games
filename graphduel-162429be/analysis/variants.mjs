/*
 * Variant experiment runner for Graph Duel.
 *
 * Usage: node analysis/variants.mjs [--games N] [--greedy N] [--states N]
 *        [--maps id,id] [--variants name,name]
 *
 * Resource limits (hard caps, enforced before any work):
 *   - exhaustive state space per config: --states (default 400,000)
 *   - games per config: --games (default 1200), --greedy (default 300),
 *     each game at most 200 plies
 *   - the script writes no files; all results go to stdout. At the
 *     default caps the estimated in-memory state storage is
 *     400,000 states x ~512 bytes ~= 200 MB, far below the 20 GB
 *     budget. A --games value above 20,000 is rejected.
 */
import { VARIANT_MAPS, DEFAULT_VARIANT, simulate, solveExhaustive } from './variants-core.mjs';

const DISK_BUDGET_BYTES = 20 * 1024 ** 3;
const EST_BYTES_PER_STATE = 512;

const VARIANTS = Object.freeze({
  'standard': {},
  'no-backtrack': { noBacktrack: true },
  'shuttle-delete': { shuttleDelete: true },
  'capture': { capture: true },
  'capture+no-backtrack': { capture: true, noBacktrack: true },
  'capture+extra-turn': { capture: true, captureExtraTurn: true },
  'no-revisit': { noRevisit: true },
  'edge-once': { edgeOnce: true },
  'one-way-bridges': { oneWayBridges: true },
  'sudden-death-40': { plyLimit: 40 },
});

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const GAMES = Number(arg('games', 1200));
const GREEDY = Number(arg('greedy', 300));
const MAX_STATES = Number(arg('states', 400_000));
const MAP_IDS = arg('maps', Object.keys(VARIANT_MAPS).join(',')).split(',');
const VARIANT_IDS = arg('variants', Object.keys(VARIANTS).join(',')).split(',');

if (!(GAMES > 0 && GAMES <= 20_000) || !(GREEDY >= 0 && GREEDY <= 20_000) || !(MAX_STATES > 0)) {
  throw new Error('Limits exceeded: keep --games/--greedy <= 20000 and --states > 0');
}
if (MAX_STATES * EST_BYTES_PER_STATE > DISK_BUDGET_BYTES) {
  throw new Error(`--states ${MAX_STATES} would exceed the 20 GB budget`);
}
for (const id of [...MAP_IDS, ...VARIANT_IDS]) {
  if (!(id in (id in VARIANT_MAPS ? VARIANT_MAPS : VARIANTS))) {
    throw new Error(`Unknown map or variant: ${id}`);
  }
}
console.log(`Budget: <= ${MAX_STATES.toLocaleString()} exhaustive states/config ` +
  `(~${(MAX_STATES * EST_BYTES_PER_STATE / 1e6).toFixed(0)} MB est.), <= ${GAMES} random + ` +
  `${GREEDY} greedy games/config, 200 plies max, no files written (20 GB cap).`);
console.log('map | variant | exhaustive | random P1/P2/draw | mean plies | greedy P1/P2/draw | cap/del per game | branch');

const pct = (n, d) => `${(100 * n / d).toFixed(1)}%`;
for (const mapId of MAP_IDS) {
  for (const variantId of VARIANT_IDS) {
    const variant = { ...DEFAULT_VARIANT, ...VARIANTS[variantId] };
    const exhaustive = ['standard', 'capture', 'no-backtrack', 'capture+no-backtrack', 'shuttle-delete'].includes(variantId)
      ? solveExhaustive(VARIANT_MAPS[mapId], variant, MAX_STATES) : null;
    const random = simulate(VARIANT_MAPS[mapId], variant, GAMES);
    const greedy = GREEDY ? simulate(VARIANT_MAPS[mapId], variant, GREEDY, { greedy: true, seed: 0xBADC0DE }) : null;
    const ex = exhaustive
      ? (exhaustive.capped ? `capped @${exhaustive.states.toLocaleString()} states`
          : `${exhaustive.states.toLocaleString()} states, start: ${exhaustive.start} ` +
            `(${pct(exhaustive.win1, exhaustive.states)} P1 / ${pct(exhaustive.win2, exhaustive.states)} P2 / ${pct(exhaustive.draw, exhaustive.states)} draw)`)
      : '—';
    console.log(`${mapId} | ${variantId} | ${ex} | ${pct(random.p1, GAMES)}/${pct(random.p2, GAMES)}/${pct(random.draw, GAMES)} | ` +
      `${random.meanPlies.toFixed(1)} | ${greedy ? `${pct(greedy.p1, GREEDY)}/${pct(greedy.p2, GREEDY)}/${pct(greedy.draw, GREEDY)}` : '—'} | ` +
      `${random.capturesPerGame.toFixed(2)}/${random.deletionsPerGame.toFixed(2)} | ${random.meanBranch.toFixed(2)}`);
  }
}
