import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../js/engine.js';

const playAll = cols => cols.reduce((game, column) => G.playMove(game, column), G.createGame());
const idx = (row, col) => row * 7 + col;

test('the board starts empty, with Player 1 to move', () => {
  assert.deepEqual(G.createInitialState(), {
    board: new Array(42).fill(0), currentPlayer: 1, moveCount: 0,
  });
  const game = G.createGame();
  assert.equal(game.result.over, false);
  assert.deepEqual([game.positions.length, game.moves.length], [1, 0]);
  assert.deepEqual(G.getLegalMoves(game.state), [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(G.dropRow(game.state.board, 3), 5);
  assert.notEqual(G.serializeState(game.state),
    G.serializeState({ ...game.state, currentPlayer: 2 }));
});

test('discs fall to the lowest empty cell and turns alternate', () => {
  const s0 = G.createInitialState();
  const s1 = G.applyMove(s0, 3);
  const s2 = G.applyMove(s1, 3);
  const s3 = G.applyMove(s2, 3);
  assert.deepEqual([s0, s1, s2, s3].map(s => s.currentPlayer), [1, 2, 1, 2]);
  assert.deepEqual([s0, s1, s2, s3].map(s => s.moveCount), [0, 1, 2, 3]);
  assert.deepEqual([s3.board[idx(5, 3)], s3.board[idx(4, 3)], s3.board[idx(3, 3)]], [1, 2, 1]);
  assert.deepEqual(s0.board, new Array(42).fill(0), 'the old state is untouched');
  assert.ok(Object.isFrozen(s1) && Object.isFrozen(s1.board));
});

test('illegal moves are rejected, including full columns', () => {
  const s = G.createInitialState();
  for (const bad of [-1, 7, 3.5, '3', null]) assert.equal(G.isLegalMove(s, bad), false, String(bad));
  assert.throws(() => G.applyMove(s, 7), RangeError);
  const full = playAll([0, 0, 0, 0, 0, 0]); // alternating discs: no win
  assert.equal(full.result.over, false);
  assert.equal(G.isLegalMove(full.state, 0), false);
  assert.deepEqual(G.getLegalMoves(full.state), [1, 2, 3, 4, 5, 6]);
  assert.equal(G.dropRow(full.state.board, 0), -1);
  assert.throws(() => G.playMove(full, 0), RangeError);
});

test('four in a row wins in every direction', () => {
  const wins = [
    ['horizontal', [0, 6, 1, 6, 2, 6, 3], [idx(5, 0), idx(5, 1), idx(5, 2), idx(5, 3)]],
    ['vertical', [3, 0, 3, 0, 3, 0, 3], [idx(2, 3), idx(3, 3), idx(4, 3), idx(5, 3)]],
    ['diagonal up', [0, 1, 1, 2, 3, 3, 2, 3, 2, 4, 3], [idx(5, 0), idx(4, 1), idx(3, 2), idx(2, 3)]],
    ['diagonal down', [3, 0, 1, 0, 0, 1, 1, 2, 2, 4, 0], [idx(2, 0), idx(3, 1), idx(4, 2), idx(5, 3)]],
  ];
  for (const [name, cols, line] of wins) {
    const game = playAll(cols);
    assert.deepEqual(game.result, { over: true, winner: 1, reason: 'connect-four', line }, name);
    assert.equal(G.canPlay(game, 0), false, `${name}: no move after the win`);
    assert.throws(() => G.playMove(game, 0), RangeError, name);
  }
});

test('three in a row is not a win', () => {
  const game = playAll([0, 6, 1, 6, 2]);
  assert.equal(game.result.over, false);
  assert.equal(G.winnerOf(game.state.board), null);
});

test('a full board with no four in a row is a draw', () => {
  const rows = ['1122112', '2211221', '1122112', '2211221', '1122112', '2211221'];
  const board = rows.join('').split('').map(Number);
  assert.equal(board.length, 42);
  assert.equal(G.winnerOf(board), null);
  assert.deepEqual(G.getGameResult({ board, currentPlayer: 1, moveCount: 42 }),
    { over: true, winner: null, reason: 'board-full', line: null });
});

test('undo restores the earlier game, even past the end', () => {
  const before = playAll([3, 2, 3]);
  const played = playAll([3, 2, 3, 4, 2]);
  const undone = G.undoMove(played, 2);
  for (const field of ['state', 'result', 'moves', 'positions']) {
    assert.deepEqual(undone[field], before[field], field);
  }
  assert.deepEqual(G.undoMove(played, 99), G.createGame());
  assert.deepEqual(G.undoMove(G.createGame()), G.createGame());
  const won = playAll([0, 6, 1, 6, 2, 6, 3]);
  assert.equal(G.undoMove(won).result.over, false);
});
