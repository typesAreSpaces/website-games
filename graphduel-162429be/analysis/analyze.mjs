/*
 * Exhaustive analysis of Graph Duel, built only on the public engine.
 *
 * What "all possible moves" can and cannot mean here:
 *
 *  1. The position graph is small (13k-25k reachable positions), so every
 *     position and every move from it can be enumerated. Retrograde analysis
 *     on that graph gives the exact game-theoretic value of every position
 *     under optimal play (win / loss / draw), including the threefold-
 *     repetition rule: a player who can avoid losing forever forces a
 *     repetition draw, and a forced win is forced within finitely many
 *     moves, before any repetition can save the defender.
 *
 *  2. Counting complete *games* (root-to-leaf paths) exactly is a different
 *     matter. Repetition is history-dependent, games can wander for
 *     thousands of plies, and the number of move sequences grows
 *     exponentially (see the walk counts below). Direct enumeration of all
 *     complete games is therefore not feasible; this script quantifies that
 *     instead of pretending otherwise.
 *
 *  3. For "how often does Player 1 win?", this script also plays games with
 *     both sides choosing uniformly at random among legal moves, using the
 *     real repetition rule, and reports frequencies with 95% intervals.
 *
 * Usage: node analysis/analyze.mjs [--games N]   (default N = 100000)
 */
import { createInitialState, getLegalMoves, applyMove,
         getGameResult, serializeState } from '../js/engine.js';

const GAMES = Number(process.argv.includes('--games')
  ? process.argv[process.argv.indexOf('--games') + 1] : 100_000);
const MAP_IDS = ['with-center', 'without-center'];
const assert = (cond, msg) => { if (!cond) throw new Error(`Invariant failed: ${msg}`); };

/* ---- 1. Reachable positions and the move graph ---- */
function buildGraph(mapId) {
  const states = new Map(); // key -> state
  const succ = new Map();   // key -> [successor keys]
  const pred = new Map();   // key -> [predecessor keys]
  const start = createInitialState(mapId);
  states.set(serializeState(start), start);
  const queue = [start];
  while (queue.length) {
    const s = queue.shift(), k = serializeState(s);
    if (getGameResult(s, 1).over) { succ.set(k, []); continue; } // terminal
    const list = [];
    for (const m of getLegalMoves(s)) {
      const n = applyMove(s, m.from, m.to), nk = serializeState(n);
      list.push(nk);
      (pred.get(nk) ?? pred.set(nk, []).get(nk)).push(k);
      if (!states.has(nk)) { states.set(nk, n); queue.push(n); }
    }
    succ.set(k, list);
  }
  return { states, succ, pred };
}

/* ---- 2. Retrograde solution: 1 = P1 wins, 2 = P2 wins, 3 = draw ---- */
function solve(graph) {
  const { states, succ, pred } = graph;
  const status = new Map(), remaining = new Map(); // successors not yet P-opponent wins
  const queue = [];
  for (const [k, s] of states) {
    const r = getGameResult(s, 1);
    if (r.over) { status.set(k, r.winner ?? 3); remaining.set(k, 0); if (r.winner) queue.push(k); }
    else { status.set(k, 0); remaining.set(k, succ.get(k).length); }
  }
  while (queue.length) {
    const v = queue.shift(), w = status.get(v);
    for (const u of pred.get(v) ?? []) {
      if (status.get(u) !== 0) continue;
      if (states.get(u).currentPlayer === w) { status.set(u, w); queue.push(u); }
      else {
        const left = remaining.get(u) - 1;
        remaining.set(u, left);
        if (left === 0) { status.set(u, w); queue.push(u); }
      }
    }
  }
  for (const k of states.keys()) if (status.get(k) === 0) status.set(k, 3);
  return status;
}

/* Check the solved values against the definition, position by position. */
function verifySolution(graph, status) {
  const { states, succ } = graph;
  for (const [k, s] of states) {
    const r = getGameResult(s, 1);
    if (r.over) {
      assert(status.get(k) === (r.winner ?? 3), `${k} terminal mismatch`);
      continue;
    }
    const next = succ.get(k).map(x => status.get(x));
    const me = s.currentPlayer, foe = me === 1 ? 2 : 1;
    if (status.get(k) === me) assert(next.includes(me), `${k} claims win but no winning move`);
    if (status.get(k) === foe) assert(next.every(x => x === foe), `${k} claims loss but can escape`);
    if (status.get(k) === 3) {
      assert(!next.includes(me), `${k} is a draw but can force a win`);
      assert(next.some(x => x !== foe), `${k} is a draw but every move loses`);
    }
  }
}

/* Distance to a forced win (plies), for winning positions only. */
function winDistances(graph, status) {
  const dist = new Map();
  for (const [k, s] of graph.states) {
    const r = getGameResult(s, 1);
    if (r.over && r.winner) dist.set(k, 0);
  }
  // Fixpoint: the winner minimises, the loser maximises, so distances only shrink.
  let changed = true;
  while (changed) {
    changed = false;
    for (const [k, s] of graph.states) {
      if (status.get(k) === 3) continue;
      const ds = graph.succ.get(k).map(x => dist.get(x)).filter(Number.isFinite);
      let d;
      if (s.currentPlayer === status.get(k)) {
        if (!ds.length) continue;
        d = 1 + Math.min(...ds);
      } else { // loser to move: every reply still wins for the other player
        if (!graph.succ.get(k).length || ds.length !== graph.succ.get(k).length) continue;
        d = 1 + Math.max(...ds);
      }
      if (dist.get(k) === undefined || d < dist.get(k)) { dist.set(k, d); changed = true; }
    }
  }
  assert(dist.size === [...status.values()].filter(v => v !== 3).length,
    'every winning position must have a finite forced-win distance');
  return dist;
}

/* ---- 3. Shortest possible wins (ignoring repetition: a shortest win repeats nothing) ---- */
function shortestWins(mapId) {
  const seen = new Set(), found = {};
  let frontier = [createInitialState(mapId)];
  seen.add(serializeState(frontier[0]));
  for (let depth = 0; depth < 40 && Object.keys(found).length < 2; depth++) {
    const next = [];
    for (const s of frontier) {
      const r = getGameResult(s, 1);
      if (r.over && r.winner) found[r.winner] ??= depth;
      if (r.over) continue;
      for (const m of getLegalMoves(s)) {
        const n = applyMove(s, m.from, m.to), k = serializeState(n);
        if (!seen.has(k)) { seen.add(k); next.push(n); }
      }
    }
    frontier = next;
  }
  return found;
}

/* ---- 4. Random play (uniform legal move), with the real repetition rule ---- */
function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pct = (n, N) => `${(100 * n / N).toFixed(2)}%`;
const ci95 = (n, N) => {
  const p = n / N, se = Math.sqrt(p * (1 - p) / N);
  return `±${(1.96 * 100 * se).toFixed(2)}pp`;
};

for (const mapId of MAP_IDS) {
  console.log(`\n=== ${mapId} ===`);
  const graph = buildGraph(mapId);
  const status = solve(graph);
  verifySolution(graph, status);
  const dist = winDistances(graph, status);
  const name = v => v === 1 ? 'P1 wins' : v === 2 ? 'P2 wins' : 'draw';
  const tally = { 1: 0, 2: 0, 3: 0 };
  for (const v of status.values()) tally[v]++;
  const terminals = { p1: 0, p2: 0, noMoves: 0 };
  for (const s of graph.states.values()) {
    const r = getGameResult(s, 1);
    if (r.winner === 1) terminals.p1++;
    else if (r.winner === 2) terminals.p2++;
    else if (r.over) terminals.noMoves++;
  }
  const maxDist = Math.max(...dist.values());
  const startKey = serializeState(createInitialState(mapId));
  console.log(`reachable positions: ${graph.states.size}`);
  console.log(`  terminal positions: P1 wins ${terminals.p1}, P2 wins ${terminals.p2}, no-move draws ${terminals.noMoves}`);
  console.log(`  under optimal play: P1 wins ${tally[1]} (${pct(tally[1], graph.states.size)}), ` +
              `P2 wins ${tally[2]} (${pct(tally[2], graph.states.size)}), ` +
              `draws ${tally[3]} (${pct(tally[3], graph.states.size)})`);
  console.log(`  starting position: ${name(status.get(startKey))} — neither player can force a win`);
  console.log(`  longest forced win: ${maxDist} plies`);
  console.log(`  shortest wins: P1 in ${shortestWins(mapId)[1]} plies, P2 in ${shortestWins(mapId)[2]} plies`);

  // First move and P2's replies.
  const start = createInitialState(mapId);
  for (const m of getLegalMoves(start)) {
    const after = applyMove(start, m.from, m.to);
    const replies = { 1: 0, 2: 0, 3: 0 };
    for (const r of getLegalMoves(after)) replies[status.get(serializeState(applyMove(after, r.from, r.to)))]++;
    console.log(`  opening ${m.from}-${m.to}: ${name(status.get(serializeState(after)))}; ` +
      `P2 replies: ${replies[1]} lose, ${replies[3]} draw, ${replies[2]} win`);
  }

  // Move-sequence growth (BigInt DP over positions; walks may revisit).
  let walks = new Map([[startKey, 1n]]);
  const growth = {};
  for (let d = 1; d <= 30; d++) {
    const next = new Map();
    for (const [k, c] of walks) for (const nk of graph.succ.get(k) ?? [])
      next.set(nk, (next.get(nk) ?? 0n) + c);
    walks = next;
    if ([10, 13, 17, 20, 25, 30].includes(d)) growth[d] = [...walks.values()].reduce((a, b) => a + b, 0n);
  }
  console.log('  move sequences of length d (walks, ignoring game end): ' +
    Object.entries(growth).map(([d, c]) => `${d}: ${c}`).join(', '));

  // Random play.
  const random = mulberry32(0xC0FFEE);
  const mc = { p1: 0, p2: 0, rep: 0, noMoves: 0 };
  let plies = 0, longest = 0;
  for (let i = 0; i < GAMES; i++) {
    const s0 = createInitialState(mapId);
    let state = s0, counts = new Map([[serializeState(state), 1]]), r;
    while (!(r = getGameResult(state, counts.get(serializeState(state)) ?? 1)).over) {
      const moves = getLegalMoves(state);
      const mv = moves[Math.floor(random() * moves.length)];
      state = applyMove(state, mv.from, mv.to);
      const k = serializeState(state);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    plies += state.moveCount; longest = Math.max(longest, state.moveCount);
    if (r.winner === 1) mc.p1++; else if (r.winner === 2) mc.p2++;
    else if (r.reason === 'repetition') mc.rep++; else mc.noMoves++;
  }
  console.log(`  random play (${GAMES.toLocaleString()} games, uniform legal moves):`);
  console.log(`    P1 wins ${mc.p1} (${pct(mc.p1, GAMES)} ${ci95(mc.p1, GAMES)}), ` +
              `P2 wins ${mc.p2} (${pct(mc.p2, GAMES)} ${ci95(mc.p2, GAMES)}), ` +
              `draws ${mc.rep + mc.noMoves} (${pct(mc.rep + mc.noMoves, GAMES)}) ` +
              `[repetition ${mc.rep}, no moves ${mc.noMoves}]`);
  console.log(`    mean game length ${(plies / GAMES).toFixed(1)} plies, longest ${longest} plies`);
}
