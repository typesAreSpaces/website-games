/*
 * Computer opponent: depth-limited negamax with alpha-beta, built only on the
 * public engine functions. No DOM. Pass `random` to make it reproducible.
 */
import { COLS, ROWS, CONNECT, applyMove, getGameResult, getLegalMoves,
         isLegalMove, opponentOf } from './engine.js';

const WIN = 1000;

/* depth: plies searched. blunder: chance of playing a random legal move. */
export const LEVELS = Object.freeze({
  easy: { depth: 1, blunder: 0.25 },
  medium: { depth: 4, blunder: 0 },
  hard: { depth: 5, blunder: 0 },
});

/* Centre columns first: better pruning and better play. */
const ORDER = [3, 2, 4, 1, 5, 0, 6];
const DIRECTIONS = [[0, 1], [1, 0], [1, 1], [-1, 1]];
const index = (row, col) => row * COLS + col;

/* Score for the player to move, from runs of four cells and the centre column. */
function evaluate(state) {
  const { board, currentPlayer } = state;
  const me = currentPlayer, opp = opponentOf(me);
  let score = 0;
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
    for (const [dr, dc] of DIRECTIONS) {
      const end = [row + dr * (CONNECT - 1), col + dc * (CONNECT - 1)];
      if (end[0] < 0 || end[0] >= ROWS || end[1] < 0 || end[1] >= COLS) continue;
      let mine = 0, theirs = 0;
      for (let k = 0; k < CONNECT; k++) {
        const cell = board[index(row + dr * k, col + dc * k)];
        if (cell === me) mine++;
        else if (cell === opp) theirs++;
      }
      if (mine && theirs) continue;
      if (mine === 3) score += 120;
      else if (mine === 2) score += 12;
      else if (mine === 1) score += 2;
      else if (theirs === 3) score -= 120;
      else if (theirs === 2) score -= 12;
      else if (theirs === 1) score -= 2;
    }
  }
  for (let row = 0; row < ROWS; row++) {
    const cell = board[index(row, 3)];
    if (cell === me) score += 6;
    else if (cell === opp) score -= 6;
  }
  return score;
}

function search(state, depth, alpha, beta) {
  const result = getGameResult(state);
  if (result.over) {
    if (result.winner === null) return 0;
    // Adding the depth prefers quick wins and slow losses.
    return (result.winner === state.currentPlayer ? 1 : -1) * (WIN + depth);
  }
  if (depth === 0) return evaluate(state);
  let best = -Infinity;
  for (const column of ORDER.filter(c => isLegalMove(state, c))) {
    best = Math.max(best, -search(applyMove(state, column), depth - 1, -beta, -alpha));
    alpha = Math.max(alpha, best);
    if (alpha >= beta) break;
  }
  return best;
}

/* The computer's { column } for a game in progress, or null if it is over. */
export function chooseMove(game, level = 'medium', random = Math.random) {
  if (game.result.over) return null;
  const { depth, blunder } = LEVELS[level];
  const moves = getLegalMoves(game.state);
  const pick = list => list[Math.floor(random() * list.length)];
  if (blunder > 0 && random() < blunder) return { column: pick(moves) };

  const scored = moves.map(column => ({
    column,
    score: -search(applyMove(game.state, column), depth - 1, -Infinity, Infinity),
  }));
  const best = Math.max(...scored.map(s => s.score));
  return { column: pick(scored.filter(s => s.score === best).map(s => s.column)) };
}
