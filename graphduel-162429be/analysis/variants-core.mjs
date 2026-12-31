/*
 * Experiment core for Graph Duel variants.
 *
 * The shipped engine (../js/engine.js) stores only a *set* of occupied
 * vertices per player: pieces are indistinguishable and a position carries
 * no history. Rules like "may not move back to the vertex it came from" or
 * "a piece that shuttles twice is deleted" therefore cannot be expressed
 * with the shipped `destinations(map, state, from)` hook. This module is a
 * separate, labelled-piece simulator used only for experiments. It reuses
 * the shipped maps where possible and defines its own extra maps.
 *
 * Variant flags (all default to the shipped rules):
 *   capture           move onto an opponent piece and remove it
 *   captureExtraTurn  a capture grants the same player another move
 *   noBacktrack       a piece may not move to the vertex it came from
 *                     on its previous move
 *   shuttleDelete     a piece that makes a second consecutive reversal
 *                     (A-D, D-A, A-D, ...) is deleted instead of moving
 *   noRevisit         a piece may never enter a vertex it has occupied
 *   edgeOnce          each undirected edge may be used once per game
 *   oneWayBridges     bridge edges may only be crossed towards the
 *                     enemy home (P1 downwards, P2 upwards)
 *   plyLimit          after this many plies, the player whose piece is
 *                     closest to the enemy home wins (tie = draw)
 *   repetitionLimit   draw when the same base position recurs this often
 *
 * Hazards are a map property, not a flag: a piece landing on a hazard
 * vertex is deleted.
 */
import { MAPS } from '../js/maps.js';

export const DEFAULT_VARIANT = Object.freeze({
  capture: false,
  captureExtraTurn: false,
  noBacktrack: false,
  shuttleDelete: false,
  noRevisit: false,
  edgeOnce: false,
  oneWayBridges: false,
  plyLimit: 0,
  repetitionLimit: 3,
});

/* ---- Maps ---- */

export function defineVariantMap({ id, name, edges, homes, starts, bridges = [], hazards = [] }) {
  const adjacency = {};
  const link = (a, b) => (adjacency[a] ??= []).push(b);
  for (const [a, b] of edges) { link(a, b); link(b, a); }
  for (const list of Object.values(adjacency)) Object.freeze(list.sort());
  return Object.freeze({
    id, name, edges, homes, starts, bridges, hazards: Object.freeze([...hazards]),
    vertices: Object.freeze(Object.keys(adjacency).sort()),
    adjacency: Object.freeze(adjacency),
  });
}

const RECTANGLES = [
  ['A', 'B'], ['B', 'C'], ['C', 'F'], ['F', 'E'], ['E', 'D'], ['D', 'A'],
  ['G', 'H'], ['H', 'I'], ['I', 'L'], ['L', 'K'], ['K', 'J'], ['J', 'G'],
];
const HOMES = { 1: 'B', 2: 'K' };
const STARTS = { 1: ['A', 'B', 'C'], 2: ['J', 'K', 'L'] };
const GRID_ROWS = [['A', 'B', 'C'], ['D', 'E', 'F'], ['G', 'H', 'I'], ['J', 'K', 'L'], ['M', 'N', 'O']];
const GRID_EDGES = [];
for (const row of GRID_ROWS) for (let i = 0; i < row.length - 1; i++) GRID_EDGES.push([row[i], row[i + 1]]);
for (let r = 0; r < GRID_ROWS.length - 1; r++) for (let c = 0; c < 3; c++) GRID_EDGES.push([GRID_ROWS[r][c], GRID_ROWS[r + 1][c]]);

export const VARIANT_MAPS = Object.freeze({
  'with-center': defineVariantMap({
    id: 'with-center', name: 'A – central vertex',
    edges: [...RECTANGLES, ['E', 'M'], ['M', 'H']], homes: HOMES, starts: STARTS,
    bridges: [['E', 'M'], ['M', 'H']],
  }),
  'without-center': defineVariantMap({
    id: 'without-center', name: 'B – no central vertex',
    edges: [...RECTANGLES, ['E', 'H']], homes: HOMES, starts: STARTS,
    bridges: [['E', 'H']],
  }),
  'double-bridge': defineVariantMap({
    id: 'double-bridge', name: 'Two bridges between the rings',
    edges: [...RECTANGLES, ['E', 'H'], ['F', 'I']], homes: HOMES, starts: STARTS,
    bridges: [['E', 'H'], ['F', 'I']],
  }),
  'wide': defineVariantMap({
    id: 'wide', name: 'Diagonal shortcuts inside each ring',
    edges: [...RECTANGLES, ['E', 'H'], ['A', 'E'], ['C', 'E'], ['J', 'H'], ['L', 'H']],
    homes: HOMES, starts: STARTS, bridges: [['E', 'H']],
  }),
  'hub': defineVariantMap({
    id: 'hub', name: 'Central vertex M connected to all four sides',
    edges: [...RECTANGLES, ['E', 'M'], ['M', 'H'], ['M', 'D'], ['M', 'F'], ['M', 'G'], ['M', 'I']],
    homes: HOMES, starts: STARTS, bridges: [['E', 'M'], ['M', 'H']],
  }),
  'grid-5x3': defineVariantMap({
    id: 'grid-5x3', name: 'Plain 5×3 grid, no bottleneck',
    edges: GRID_EDGES, homes: { 1: 'B', 2: 'N' }, starts: { 1: ['A', 'B', 'C'], 2: ['M', 'N', 'O'] },
    bridges: [['D', 'G'], ['E', 'H'], ['F', 'I'], ['G', 'J'], ['H', 'K'], ['I', 'L']],
  }),
  'tilted': defineVariantMap({
    id: 'tilted', name: 'Asymmetric: P1 gets an extra D–H shortcut',
    edges: [...RECTANGLES, ['E', 'H'], ['D', 'H']], homes: HOMES, starts: STARTS,
    bridges: [['E', 'H']],
  }),
  'poison-centre': defineVariantMap({
    id: 'poison-centre', name: 'Central vertex M deletes a piece that lands on it',
    edges: [...RECTANGLES, ['E', 'M'], ['M', 'H']], homes: HOMES, starts: STARTS,
    bridges: [['E', 'M'], ['M', 'H']], hazards: ['M'],
  }),
});

/* Sanity: the two shipped maps must match the variant copies exactly. */
for (const id of ['with-center', 'without-center']) {
  const shipped = MAPS[id], copy = VARIANT_MAPS[id];
  if (JSON.stringify(shipped.adjacency) !== JSON.stringify(copy.adjacency)
      || JSON.stringify(shipped.homes) !== JSON.stringify(copy.homes)
      || JSON.stringify(shipped.starts) !== JSON.stringify(copy.starts)) {
    throw new Error(`Variant map ${id} diverges from the shipped map`);
  }
}

/* ---- Simulator ---- */

const opponentOf = player => (player === 1 ? 2 : 1);
const edgeKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);

const distanceCache = new Map();
export function homeDistances(map) {
  if (!distanceCache.has(map.id)) {
    const from = source => {
      const dist = { [source]: 0 };
      const queue = [source];
      for (const v of queue) for (const w of map.adjacency[v]) {
        if (!(w in dist)) { dist[w] = dist[v] + 1; queue.push(w); }
      }
      return dist;
    };
    distanceCache.set(map.id, { 1: from(map.homes[1]), 2: from(map.homes[2]) });
  }
  return distanceCache.get(map.id);
}

export function createInitialSim(map) {
  const pieces = [];
  for (const player of [1, 2]) for (const [i, vertex] of map.starts[player].entries()) {
    pieces.push({ id: `p${player}-${i + 1}`, player, vertex, prev: null, reversals: 0,
                  visited: new Set([vertex]) });
  }
  return { map, pieces, currentPlayer: 1, ply: 0, usedEdges: new Set(), lastMove: null };
}

const occupant = (state, vertex) => state.pieces.find(p => p.vertex === vertex) ?? null;

export function legalMoves(state, variant = DEFAULT_VARIANT) {
  const { map } = state;
  const hazard = new Set(map.hazards);
  const moves = [];
  for (const piece of state.pieces) {
    if (piece.player !== state.currentPlayer) continue;
    for (const to of map.adjacency[piece.vertex]) {
      if (variant.noRevisit && piece.visited.has(to)) continue;
      if (variant.edgeOnce && state.usedEdges.has(edgeKey(piece.vertex, to))) continue;
      if (variant.noBacktrack && piece.prev === to) continue;
      if (variant.oneWayBridges) {
        const bridge = map.bridges.find(([a, b]) => (a === piece.vertex && b === to) || (b === piece.vertex && a === to));
        if (bridge && ((state.currentPlayer === 1 && piece.vertex !== bridge[0]) ||
                       (state.currentPlayer === 2 && piece.vertex !== bridge[1]))) continue;
      }
      const occ = occupant(state, to);
      if (occ && occ.player === piece.player) continue;
      if (occ && !variant.capture) continue;
      const reversal = piece.prev === to;
      moves.push({
        from: piece.vertex, to, pieceId: piece.id,
        captures: Boolean(occ), reversal,
        deletes: (variant.shuttleDelete && reversal && piece.reversals >= 1) || hazard.has(to),
      });
    }
  }
  return moves;
}

export function applySim(state, move, variant = DEFAULT_VARIANT) {
  const piece = state.pieces.find(p => p.id === move.pieceId);
  if (!piece || piece.vertex !== move.from) throw new RangeError(`Illegal move: ${move.from}-${move.to}`);
  let pieces = state.pieces.map(p => ({ ...p }));
  if (move.captures) pieces = pieces.filter(p => p.vertex !== move.to);
  if (move.deletes) {
    pieces = pieces.filter(p => p.id !== piece.id);
  } else {
    const moved = pieces.find(p => p.id === piece.id);
    moved.vertex = move.to;
    moved.prev = move.from;
    moved.reversals = move.reversal ? piece.reversals + 1 : 0;
    if (variant.noRevisit) moved.visited = new Set([...piece.visited, move.to]);
  }
  const usedEdges = variant.edgeOnce ? new Set([...state.usedEdges, edgeKey(move.from, move.to)]) : state.usedEdges;
  const next = { ...state, pieces, ply: state.ply + 1, usedEdges,
                 lastMove: { from: move.from, to: move.to, captures: move.captures, player: state.currentPlayer } };
  const winner = winnerOf(next);
  next.currentPlayer = (variant.captureExtraTurn && move.captures && winner === null)
    ? state.currentPlayer : opponentOf(state.currentPlayer);
  return next;
}

export function winnerOf(state) {
  const { map } = state;
  if (state.pieces.some(p => p.player === 1 && p.vertex === map.homes[2])) return 1;
  if (state.pieces.some(p => p.player === 2 && p.vertex === map.homes[1])) return 2;
  if (!state.pieces.some(p => p.player === 1)) return 2;
  if (!state.pieces.some(p => p.player === 2)) return 1;
  return null;
}

export function getSimResult(state, variant = DEFAULT_VARIANT, repetitions = 1) {
  const winner = winnerOf(state);
  if (winner !== null) {
    const byHome = (winner === 1 && state.pieces.some(p => p.player === 1 && p.vertex === state.map.homes[2]))
      || (winner === 2 && state.pieces.some(p => p.player === 2 && p.vertex === state.map.homes[1]));
    return { over: true, winner, reason: byHome ? 'home-reached' : 'elimination' };
  }
  if (variant.plyLimit && state.ply >= variant.plyLimit) {
    const dist = homeDistances(state.map);
    const best = player => Math.min(...state.pieces.filter(p => p.player === player)
      .map(p => dist[opponentOf(player)][p.vertex]));
    const [a, b] = [best(1), best(2)];
    return a === b ? { over: true, winner: null, reason: 'ply-limit-draw' }
                   : { over: true, winner: a < b ? 1 : 2, reason: 'ply-limit' };
  }
  if (legalMoves(state, variant).length === 0) return { over: true, winner: null, reason: 'no-legal-moves' };
  if (repetitions >= variant.repetitionLimit) return { over: true, winner: null, reason: 'repetition' };
  return { over: false, winner: null, reason: null };
}

export function baseKey(state) {
  const by = player => state.pieces.filter(p => p.player === player).map(p => p.vertex).sort().join(',');
  return [state.map.id, by(1), by(2), state.currentPlayer].join('|');
}

/* History-aware key for exhaustive solving: previous vertex of every piece,
 * plus the reversal counter when shuttle-deletion can trigger. */
export function historyKey(state, variant) {
  if (!variant.noBacktrack && !variant.shuttleDelete) return baseKey(state);
  const trail = [...state.pieces].sort((a, b) => a.vertex.localeCompare(b.vertex)
    || String(a.prev ?? '').localeCompare(String(b.prev ?? '')))
    .map(p => `${p.vertex}:${p.prev ?? '-'}${variant.shuttleDelete ? `:${p.reversals}` : ''}`).join(',');
  return `${baseKey(state)}|${trail}`;
}

/* ---- Policies and Monte Carlo ---- */

export function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function playOne(map, variant, choose, random, maxPly = 200) {
  let state = createInitialSim(map);
  const counts = new Map([[baseKey(state), 1]]);
  let captures = 0, deletions = 0, branchSum = 0;
  while (true) {
    const result = getSimResult(state, variant, counts.get(baseKey(state)) ?? 1);
    if (result.over || state.ply >= maxPly) {
      return { winner: result.over ? result.winner : null,
               reason: result.over ? result.reason : 'ply-cap', plies: state.ply,
               captures, deletions, branch: state.ply ? branchSum / state.ply : 0 };
    }
    const moves = legalMoves(state, variant);
    branchSum += moves.length;
    const move = choose(state, moves, variant, random);
    if (move.captures) captures++;
    if (move.deletes) deletions++;
    state = applySim(state, move, variant);
    const key = baseKey(state);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
}

const randomChoose = (_state, moves, _variant, random) => moves[Math.floor(random() * moves.length)];

function greedyChoose(state, moves, variant, random) {
  const dist = homeDistances(state.map);
  const scored = moves.map(move => {
    const next = applySim(state, move, variant);
    if (winnerOf(next) === state.currentPlayer) return { move, score: -1e9 };
    const goal = dist[opponentOf(state.currentPlayer)];
    const steps = next.pieces.filter(p => p.player === state.currentPlayer).map(p => goal[p.vertex]);
    const score = (move.deletes ? 100 : 0) + (steps.length ? Math.min(...steps) : 99) * 10
      + (steps.length ? steps.reduce((a, b) => a + b, 0) : 0);
    return { move, score };
  });
  const best = Math.min(...scored.map(s => s.score));
  const tied = scored.filter(s => s.score === best);
  return tied[Math.floor(random() * tied.length)].move;
}

export function simulate(map, variant, games, { greedy = false, seed = 0xC0FFEE, maxPly = 200 } = {}) {
  const random = mulberry32(seed);
  const tally = { p1: 0, p2: 0, draw: 0 };
  let plies = 0, captures = 0, deletions = 0, branch = 0;
  for (let i = 0; i < games; i++) {
    const r = playOne(map, variant, greedy ? greedyChoose : randomChoose, random, maxPly);
    if (r.winner === 1) tally.p1++; else if (r.winner === 2) tally.p2++; else tally.draw++;
    plies += r.plies; captures += r.captures; deletions += r.deletions; branch += r.branch;
  }
  return { ...tally, games, meanPlies: plies / games, capturesPerGame: captures / games,
           deletionsPerGame: deletions / games, meanBranch: branch / games };
}

/* ---- Exhaustive retrograde solving (cycle = draw, as in analysis/analyze.mjs) ---- */

export function solveExhaustive(map, variant, maxStates = 400_000) {
  const states = new Map(), succ = new Map(), pred = new Map();
  const start = createInitialSim(map);
  states.set(historyKey(start, variant), start);
  const queue = [start];
  while (queue.length) {
    const s = queue.shift(), k = historyKey(s, variant);
    if (getSimResult(s, variant).over) { succ.set(k, []); continue; }
    const list = [];
    for (const m of legalMoves(s, variant)) {
      const n = applySim(s, m, variant), nk = historyKey(n, variant);
      list.push(nk);
      (pred.get(nk) ?? pred.set(nk, []).get(nk)).push(k);
      if (!states.has(nk)) {
        if (states.size >= maxStates) return { capped: true, states: states.size };
        states.set(nk, n); queue.push(n);
      }
    }
    succ.set(k, list);
  }
  const status = new Map(), remaining = new Map(), queue2 = [];
  for (const [k, s] of states) {
    const r = getSimResult(s, variant);
    if (r.over) { status.set(k, r.winner ?? 3); remaining.set(k, 0); if (r.winner) queue2.push(k); }
    else { status.set(k, 0); remaining.set(k, succ.get(k).length); }
  }
  while (queue2.length) {
    const v = queue2.shift(), w = status.get(v);
    for (const u of pred.get(v) ?? []) {
      if (status.get(u) !== 0) continue;
      if (states.get(u).currentPlayer === w) { status.set(u, w); queue2.push(u); }
      else {
        const left = remaining.get(u) - 1;
        remaining.set(u, left);
        if (left === 0) { status.set(u, w); queue2.push(u); }
      }
    }
  }
  for (const k of states.keys()) if (status.get(k) === 0) status.set(k, 3);
  const tally = { 1: 0, 2: 0, 3: 0 };
  for (const v of status.values()) tally[v]++;
  const startStatus = status.get(historyKey(start, variant));
  return { capped: false, states: states.size, start: startStatus === 1 ? 'P1' : startStatus === 2 ? 'P2' : 'draw',
           win1: tally[1], win2: tally[2], draw: tally[3] };
}
