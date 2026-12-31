/*
 * Graph Duel engine: deterministic, no DOM, runs in browsers and in Node.
 *
 * Two layers:
 *
 *  1. Positions. A state is an immutable plain object
 *       { mapId, player1: [...], player2: [...], currentPlayer, moveCount, prev }
 *     `prev` maps each occupied vertex to the vertex its piece came from on
 *     its last move (absent for pieces that have not moved). It exists only
 *     for no-backtrack rules; repetition is counted on occupancy alone, as
 *     in the experiments. Everything a search or an exhaustive analysis
 *     needs is here.
 *
 *  2. Games. A game is a sequence of positions with repetition counts, for
 *     what one position cannot know: threefold repetition and undo.
 *
 * Every function takes the rules as an optional last argument.
 */
import { getMap } from './maps.js';
import { STANDARD_RULES } from './rules.js';

const ONGOING = Object.freeze({ over: false, winner: null, reason: null });
const finished = (winner, reason) => Object.freeze({ over: true, winner, reason });

/* ---- Positions ---- */

function makeState(mapId, player1, player2, currentPlayer, moveCount, prev = {}) {
  return Object.freeze({
    mapId,
    player1: Object.freeze([...player1].sort()),
    player2: Object.freeze([...player2].sort()),
    currentPlayer, moveCount,
    prev: Object.freeze({ ...prev }),
  });
}

export function createInitialState(mapId) {
  const { starts } = getMap(mapId);
  return makeState(mapId, starts[1], starts[2], 1, 0);
}

export const piecesOf = (state, player) => (player === 1 ? state.player1 : state.player2);
export const opponentOf = player => (player === 1 ? 2 : 1);

/* The player whose piece is on `vertex`, or null. */
export function ownerOf(state, vertex) {
  if (state.player1.includes(vertex)) return 1;
  return state.player2.includes(vertex) ? 2 : null;
}

/* Destinations of the piece on `vertex`; [] if it may not move now. */
export function getLegalMovesForPiece(state, vertex, rules = STANDARD_RULES) {
  const map = getMap(state.mapId);
  if (rules.winner(map, state) !== null) return [];
  if (!piecesOf(state, state.currentPlayer).includes(vertex)) return [];
  return rules.destinations(map, state, vertex);
}

/* All legal moves, as { from, to }, in a fixed order. */
export function getLegalMoves(state, rules = STANDARD_RULES) {
  return piecesOf(state, state.currentPlayer).flatMap(
    from => getLegalMovesForPiece(state, from, rules).map(to => ({ from, to })));
}

export function isLegalMove(state, from, to, rules = STANDARD_RULES) {
  return getLegalMovesForPiece(state, from, rules).includes(to);
}

/* The next state. Throws on an illegal move; `state` is never modified. */
export function applyMove(state, from, to, rules = STANDARD_RULES) {
  if (!isLegalMove(state, from, to, rules)) throw new RangeError(`Illegal move: ${from}-${to}`);
  const { player1, player2 } = rules.movePieces(getMap(state.mapId), state, from, to);
  // The moved piece's trail moves with it; a captured piece's trail goes too.
  const prev = { ...(state.prev ?? {}) };
  delete prev[from];
  delete prev[to];
  prev[to] = from;
  return makeState(state.mapId, player1, player2, opponentOf(state.currentPlayer), state.moveCount + 1, prev);
}

/*
 * { over, winner, reason }. `winner` is null for a draw. `repetitions` is how
 * often this position has occurred; a lone position counts once.
 */
export function getGameResult(state, repetitions = 1, rules = STANDARD_RULES) {
  const map = getMap(state.mapId);
  const winner = rules.winner(map, state);
  if (winner !== null) return finished(winner, rules.winReason ? rules.winReason(map, state) : 'home-reached');
  if (getLegalMoves(state, rules).length === 0) return finished(null, 'no-legal-moves');
  if (repetitions >= rules.repetitionLimit) return finished(null, 'repetition');
  return ONGOING;
}

/*
 * Canonical identifier, e.g. "with-center|A,B,C|J,K,L|1". Order of a player's
 * pieces does not matter, and the move count and `prev` trail are deliberately
 * left out, so repetition is about the position, not how pieces got there.
 */
export function serializeState(state) {
  const list = vertices => [...vertices].sort().join(',');
  return [state.mapId, list(state.player1), list(state.player2), state.currentPlayer].join('|');
}

/* ---- Games ---- */

/* positions[k] is the state after k moves; moves[k] leads from it to the next. */
function makeGame(positions, moves, rules) {
  const counts = new Map();
  for (const p of positions) {
    const key = serializeState(p);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const state = positions[positions.length - 1];
  const result = getGameResult(state, counts.get(serializeState(state)), rules);
  return Object.freeze({ positions, moves, rules, counts, state, result });
}

/* Also how a game is restarted or moved to another map. */
export function createGame(mapId, rules = STANDARD_RULES) {
  return makeGame([createInitialState(mapId)], [], rules);
}

export function canPlay(game, from, to) {
  return !game.result.over && isLegalMove(game.state, from, to, game.rules);
}

/* A new game with the move played. Throws if it is illegal or the game is over. */
export function playMove(game, from, to) {
  if (game.result.over) throw new RangeError('The game is over');
  const next = applyMove(game.state, from, to, game.rules);
  return makeGame([...game.positions, next], [...game.moves, { from, to }], game.rules);
}

/* A new game with the last `steps` moves taken back. */
export function undoMove(game, steps = 1) {
  const keep = Math.max(0, game.moves.length - steps);
  return makeGame(game.positions.slice(0, keep + 1), game.moves.slice(0, keep), game.rules);
}
