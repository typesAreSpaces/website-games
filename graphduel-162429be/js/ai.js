/*
 * Computer opponent: depth-limited negamax with alpha-beta, built only on the
 * public engine functions. No DOM. Pass `random` to make it reproducible.
 */
import { getMap } from './maps.js';
import { applyMove, getGameResult, getLegalMoves, opponentOf, piecesOf, serializeState } from './engine.js';

const WIN = 1000;

/* depth: plies searched. blunder: chance of playing a random legal move. */
export const LEVELS = Object.freeze({
  easy: { depth: 1, blunder: 0.25 },
  medium: { depth: 4, blunder: 0 },
  hard: { depth: 8, blunder: 0 },
});

/* Graph distance from every vertex to each home, ignoring the pieces. */
const distanceCache = new Map();
function homeDistances(map) {
  if (!distanceCache.has(map)) {
    const from = source => {
      const dist = { [source]: 0 };
      const queue = [source];
      for (const v of queue) for (const w of map.adjacency[v]) {
        if (!(w in dist)) { dist[w] = dist[v] + 1; queue.push(w); }
      }
      return dist;
    };
    distanceCache.set(map, { 1: from(map.homes[1]), 2: from(map.homes[2]) });
  }
  return distanceCache.get(map);
}

/* Score for the player to move: being closer to the enemy home is better. */
function evaluate(state) {
  const distances = homeDistances(getMap(state.mapId));
  const progress = player => {
    const goal = distances[opponentOf(player)];
    const steps = piecesOf(state, player).map(v => goal[v]);
    return -4 * Math.min(...steps) - steps.reduce((a, b) => a + b, 0);
  };
  return progress(state.currentPlayer) - progress(opponentOf(state.currentPlayer));
}

function search(state, depth, alpha, beta, rules) {
  const result = getGameResult(state, 1, rules);
  if (result.over) {
    if (result.winner === null) return 0;
    // Adding the depth prefers quick wins and slow losses.
    return (result.winner === state.currentPlayer ? 1 : -1) * (WIN + depth);
  }
  if (depth === 0) return evaluate(state);
  let best = -Infinity;
  for (const { from, to } of getLegalMoves(state, rules)) {
    best = Math.max(best, -search(applyMove(state, from, to, rules), depth - 1, -beta, -alpha, rules));
    alpha = Math.max(alpha, best);
    if (alpha >= beta) break;
  }
  return best;
}

/* The computer's { from, to } for a game in progress, or null if it is over. */
export function chooseMove(game, level = 'medium', random = Math.random) {
  if (game.result.over) return null;
  const { depth, blunder } = LEVELS[level];
  const { state, rules, counts } = game;
  const moves = getLegalMoves(state, rules);
  const pick = list => list[Math.floor(random() * list.length)];
  if (blunder > 0 && random() < blunder) return pick(moves);

  const scored = moves.map(move => {
    const next = applyMove(state, move.from, move.to, rules);
    const seen = (counts.get(serializeState(next)) ?? 0) + 1;
    const drawn = getGameResult(next, seen, rules).reason === 'repetition';
    return { move, score: drawn ? 0 : -search(next, depth - 1, -Infinity, Infinity, rules) };
  });
  const best = Math.max(...scored.map(s => s.score));
  return pick(scored.filter(s => s.score === best).map(s => s.move));
}
