/*
 * Connect 4 engine: deterministic, no DOM, runs in browsers and in Node.
 *
 *  1. Positions. A state is an immutable plain object
 *       { board, currentPlayer, moveCount }
 *     where `board` is 42 cells, row by row from the top (index row * 7 + col),
 *     holding 0 (empty), 1 or 2. Everything a search needs is here.
 *
 *  2. Games. A game is a sequence of positions, for what one position cannot
 *     know: undo.
 *
 * A move is a column, 0-6 left to right. The disc falls to the lowest empty
 * cell in that column.
 */
export const COLS = 7, ROWS = 6, CONNECT = 4;

const index = (row, col) => row * COLS + col;

function makeState(board, currentPlayer, moveCount) {
  return Object.freeze({ board: Object.freeze([...board]), currentPlayer, moveCount });
}

export function createInitialState() {
  return makeState(new Array(ROWS * COLS).fill(0), 1, 0);
}

export const opponentOf = player => (player === 1 ? 2 : 1);

/* The row a disc dropped in `column` lands on, or -1 if the column is full. */
export function dropRow(board, column) {
  for (let row = ROWS - 1; row >= 0; row--) {
    if (board[index(row, column)] === 0) return row;
  }
  return -1;
}

/* Columns with room for a disc, left to right. */
export function getLegalMoves(state) {
  const moves = [];
  for (let column = 0; column < COLS; column++) {
    if (dropRow(state.board, column) >= 0) moves.push(column);
  }
  return moves;
}

export function isLegalMove(state, column) {
  return Number.isInteger(column) && column >= 0 && column < COLS &&
    dropRow(state.board, column) >= 0;
}

/* The next state. Throws on an illegal move; `state` is never modified. */
export function applyMove(state, column) {
  if (!isLegalMove(state, column)) throw new RangeError(`Illegal move: column ${column}`);
  const board = [...state.board];
  board[index(dropRow(board, column), column)] = state.currentPlayer;
  return makeState(board, opponentOf(state.currentPlayer), state.moveCount + 1);
}

const DIRECTIONS = [[0, 1], [1, 0], [1, 1], [-1, 1]]; // right, down, down-right, up-right

/* { winner, line } for the first run of four on the board, or null. */
export function winnerOf(board) {
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
    const player = board[index(row, col)];
    if (!player) continue;
    for (const [dr, dc] of DIRECTIONS) {
      const line = [index(row, col)];
      for (let k = 1; k < CONNECT; k++) {
        const r = row + dr * k, c = col + dc * k;
        if (r < 0 || r >= ROWS || c < 0 || c >= COLS || board[index(r, c)] !== player) break;
        line.push(index(r, c));
      }
      if (line.length === CONNECT) return { winner: player, line };
    }
  }
  return null;
}

const ONGOING = Object.freeze({ over: false, winner: null, reason: null, line: null });
const finished = (winner, reason, line) => Object.freeze({ over: true, winner, reason, line });

/* { over, winner, reason, line }. `winner` is null for a draw; `line` is the
   four winning cell indices, or null. */
export function getGameResult(state) {
  const win = winnerOf(state.board);
  if (win) return finished(win.winner, 'connect-four', win.line);
  if (state.moveCount === ROWS * COLS) return finished(null, 'board-full', null);
  return ONGOING;
}

/* Canonical identifier: the board and whose turn it is. */
export function serializeState(state) {
  return `${state.board.join(',')}|${state.currentPlayer}`;
}

/* ---- Games ---- */

/* positions[k] is the state after k moves; moves[k] leads from it to the next. */
function makeGame(positions, moves) {
  const state = positions[positions.length - 1];
  return Object.freeze({ positions, moves, state, result: getGameResult(state) });
}

/* Also how a game is restarted. */
export function createGame() {
  return makeGame([createInitialState()], []);
}

export function canPlay(game, column) {
  return !game.result.over && isLegalMove(game.state, column);
}

/* A new game with the disc dropped. Throws if it is illegal or the game is over. */
export function playMove(game, column) {
  if (game.result.over) throw new RangeError('The game is over');
  const next = applyMove(game.state, column);
  return makeGame([...game.positions, next], [...game.moves, { column }]);
}

/* A new game with the last `steps` moves taken back. */
export function undoMove(game, steps = 1) {
  const keep = Math.max(0, game.moves.length - steps);
  return makeGame(game.positions.slice(0, keep + 1), game.moves.slice(0, keep));
}
