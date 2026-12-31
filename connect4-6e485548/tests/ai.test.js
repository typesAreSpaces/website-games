import test from 'node:test';
import assert from 'node:assert/strict';
import { canPlay, createGame, playMove } from '../js/engine.js';
import { LEVELS, chooseMove } from '../js/ai.js';

const seeded = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const playAll = cols => cols.reduce((game, column) => playMove(game, column), createGame());

test('the computer plays only legal moves until the game ends', () => {
  for (const level of Object.keys(LEVELS)) {
    const random = seeded(7);
    let game = createGame();
    while (!game.result.over) {
      const move = chooseMove(game, level, random);
      assert.ok(canPlay(game, move.column), `${level}: legal move`);
      game = playMove(game, move.column);
      assert.ok(game.moves.length <= 42, `${level}: the board is finite`);
    }
    assert.equal(chooseMove(game, level, random), null);
  }
});

test('the computer takes an immediate win', () => {
  const game = playAll([0, 6, 1, 6, 2, 6]); // Player 1 has three on the bottom row
  for (const level of ['medium', 'hard']) {
    assert.deepEqual(chooseMove(game, level), { column: 3 });
  }
});

test('the computer stops an immediate loss', () => {
  const game = playAll([4, 0, 4, 1, 5, 2]); // Player 2 threatens the bottom row
  for (const level of ['medium', 'hard']) {
    assert.deepEqual(chooseMove(game, level), { column: 3 });
  }
});
