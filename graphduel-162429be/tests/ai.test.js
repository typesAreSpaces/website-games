import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../js/maps.js';
import { canPlay, createGame, playMove } from '../js/engine.js';
import { LEVELS, chooseMove } from '../js/ai.js';

const seeded = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const from = (game, state) => ({ ...game, state });

test('the computer plays only legal moves until the game ends', () => {
  for (const mapId of Object.keys(MAPS)) for (const level of Object.keys(LEVELS)) {
    const random = seeded(7);
    let game = createGame(mapId);
    while (!game.result.over) {
      const move = chooseMove(game, level, random);
      assert.ok(canPlay(game, move.from, move.to));
      game = playMove(game, move.from, move.to);
      assert.ok(game.moves.length < 5000);
    }
    assert.equal(chooseMove(game, level, random), null);
  }
});

test('the computer takes an immediate win and stops an immediate loss', () => {
  const game = createGame('without-center');
  const win = { mapId: 'without-center', player1: ['A', 'B', 'J'], player2: ['G', 'H', 'L'], currentPlayer: 1, moveCount: 0 };
  for (const level of ['medium', 'hard']) {
    assert.deepEqual(chooseMove(from(game, win), level), { from: 'J', to: 'K' });
  }
  // Player 2 threatens A-B; only C-B blocks it.
  const threat = { ...win, player1: ['C', 'E', 'I'], player2: ['A', 'K', 'L'] };
  for (const level of ['medium', 'hard']) {
    assert.deepEqual(chooseMove(from(game, threat), level), { from: 'C', to: 'B' });
  }
});
