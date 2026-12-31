import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, getMap } from '../js/maps.js';
import { STANDARD_RULES } from '../js/rules.js';
import * as G from '../js/engine.js';

const MAP_IDS = ['with-center', 'without-center'];

/* Any position, including ones that are awkward to reach by playing. */
const position = (player1, player2, currentPlayer = 1, mapId = 'without-center') =>
  ({ mapId, player1, player2, currentPlayer, moveCount: 0 });
const playAll = (game, line) =>
  line.split(' ').reduce((g, m) => G.playMove(g, m[0], m[1]), game);
/* Both sides step out and back: the starting position recurs every 4 moves. */
const SHUFFLE = 'AD JG DA GJ';

test('both maps start correctly', () => {
  for (const id of MAP_IDS) {
    assert.deepEqual(G.createInitialState(id),
      { mapId: id, player1: ['A', 'B', 'C'], player2: ['J', 'K', 'L'], currentPlayer: 1, moveCount: 0 });
    assert.equal(G.createGame(id).result.over, false);
  }
  assert.throws(() => G.createInitialState('nowhere'), RangeError);
});

test('vertex counts, edge counts and adjacency', () => {
  const [a, b] = MAP_IDS.map(getMap);
  assert.deepEqual([a.vertices.length, a.edges.length], [13, 14]);
  assert.deepEqual([b.vertices.length, b.edges.length], [12, 13]);
  const common = { A: 'BD', B: 'AC', C: 'BF', D: 'AE', F: 'CE', G: 'HJ', I: 'HL', J: 'GK', K: 'JL', L: 'IK' };
  const expected = {
    'with-center': { ...common, E: 'DFM', M: 'EH', H: 'GIM' },
    'without-center': { ...common, E: 'DFH', H: 'EGI' },
  };
  for (const map of Object.values(MAPS)) {
    const actual = Object.fromEntries(Object.entries(map.adjacency).map(([v, n]) => [v, n.join('')]));
    assert.deepEqual(actual, expected[map.id]);
    assert.deepEqual(map.homes, { 1: 'B', 2: 'K' });
  }
});

test('legal and illegal moves', () => {
  const s = G.createInitialState('with-center');
  assert.deepEqual(G.getLegalMoves(s), [{ from: 'A', to: 'D' }, { from: 'C', to: 'F' }]);
  assert.deepEqual(G.getLegalMovesForPiece(s, 'A'), ['D']);
  assert.equal(G.isLegalMove(s, 'A', 'D'), true);
  assert.equal(G.isLegalMove(s, 'A', 'E'), false, 'not adjacent');
  assert.equal(G.isLegalMove(s, 'J', 'G'), false, "opponent's piece");
  assert.equal(G.isLegalMove(s, 'D', 'E'), false, 'no piece there');
  assert.equal(G.isLegalMove(s, 'A', 'A'), false, 'no passing');
  assert.equal(G.isLegalMove(s, 'Z', 'A'), false, 'unknown vertex');
});

test('the bridge differs between the maps', () => {
  const at = map => G.getLegalMovesForPiece(position(['A', 'B', 'E'], ['J', 'K', 'L'], 1, map), 'E');
  assert.deepEqual(at('with-center'), ['D', 'F', 'M']);
  assert.deepEqual(at('without-center'), ['D', 'F', 'H']);
});

test('occupied destinations are rejected and nothing changes', () => {
  const s = position(['A', 'B', 'E'], ['H', 'K', 'L']);
  assert.equal(G.isLegalMove(s, 'A', 'B'), false, 'own piece');
  assert.equal(G.isLegalMove(s, 'E', 'H'), false, "opponent's piece");
  const before = structuredClone(s);
  assert.throws(() => G.applyMove(s, 'E', 'H'), RangeError);
  assert.deepEqual(s, before);
});

test('moves alternate turns and do not modify the old state', () => {
  const s0 = G.createInitialState('with-center');
  const s1 = G.applyMove(s0, 'A', 'D');
  const s2 = G.applyMove(s1, 'L', 'I');
  assert.deepEqual([s0, s1, s2].map(s => s.currentPlayer), [1, 2, 1]);
  assert.deepEqual([s0, s1, s2].map(s => s.moveCount), [0, 1, 2]);
  assert.deepEqual(s0.player1, ['A', 'B', 'C']);
  assert.deepEqual(s2.player1, ['B', 'C', 'D']);
  assert.deepEqual(s2.player2, ['I', 'J', 'K']);
  assert.ok(Object.isFrozen(s1) && Object.isFrozen(s1.player1));
});

test('each player wins by reaching the opposing home', () => {
  for (const id of MAP_IDS) {
    const one = G.applyMove(position(['A', 'B', 'J'], ['G', 'H', 'L'], 1, id), 'J', 'K');
    assert.deepEqual(G.getGameResult(one), { over: true, winner: 1, reason: 'home-reached' });
    const two = G.applyMove(position(['D', 'E', 'F'], ['A', 'K', 'L'], 2, id), 'A', 'B');
    assert.deepEqual(G.getGameResult(two), { over: true, winner: 2, reason: 'home-reached' });
  }
});

test('a whole game can be played to a win, and then no further move', () => {
  for (const id of MAP_IDS) {
    // Deterministic search for a short win through public functions only.
    let frontier = [G.createGame(id)];
    const seen = new Set();
    let won = null;
    while (!won) {
      const next = [];
      for (const g of frontier) for (const m of G.getLegalMoves(g.state)) {
        const h = G.playMove(g, m.from, m.to);
        const key = G.serializeState(h.state);
        if (seen.has(key)) continue;
        seen.add(key);
        if (h.result.winner) won ??= h;
        if (!h.result.over) next.push(h);
      }
      frontier = next;
      assert.ok(won || frontier.length, 'a win is reachable');
    }
    assert.equal(won.result.reason, 'home-reached');
    assert.deepEqual(G.getLegalMoves(won.state), []);
    const { player1, player2 } = won.state;
    for (const from of [...player1, ...player2]) for (const to of getMap(id).adjacency[from]) {
      assert.equal(G.canPlay(won, from, to), false);
      assert.throws(() => G.playMove(won, from, to), RangeError);
    }
  }
});

test('threefold repetition is a draw, and ends the game', () => {
  for (const id of MAP_IDS) {
    let g = playAll(G.createGame(id), SHUFFLE);
    assert.equal(g.result.over, false, 'second occurrence');
    g = playAll(g, 'AD JG DA');
    assert.equal(g.result.over, false);
    g = playAll(g, 'GJ');
    assert.deepEqual(g.result, { over: true, winner: null, reason: 'repetition' });
    assert.ok(G.getLegalMoves(g.state).length > 0, 'the position itself still has moves');
    assert.equal(G.canPlay(g, 'A', 'D'), false);
    assert.throws(() => G.playMove(g, 'A', 'D'), RangeError);
  }
});

test('repetition depends on whose turn it is', () => {
  const pieces = [['A', 'B', 'C'], ['J', 'K', 'L']];
  assert.notEqual(G.serializeState(position(...pieces, 1)), G.serializeState(position(...pieces, 2)));
});

test('no legal moves is a draw', () => {
  // A and C are shut in by D and F; B is between its own pieces.
  const s = position(['A', 'B', 'C'], ['D', 'F', 'K'], 1);
  assert.deepEqual(G.getLegalMoves(s), []);
  assert.deepEqual(G.getGameResult(s), { over: true, winner: null, reason: 'no-legal-moves' });
  assert.equal(G.getGameResult({ ...s, currentPlayer: 2 }).over, false, 'the other side could still move');
});

test('serialization is canonical', () => {
  const a = position(['C', 'A', 'B'], ['L', 'J', 'K']);
  const b = { ...position(['A', 'B', 'C'], ['J', 'K', 'L']), moveCount: 9 };
  assert.equal(G.serializeState(a), G.serializeState(b));
  assert.equal(G.serializeState(a), 'without-center|A,B,C|J,K,L|1');
  assert.deepEqual(a.player1, ['C', 'A', 'B'], 'the input is not sorted in place');
  const other = position(['J', 'K', 'L'], ['A', 'B', 'C']);
  assert.notEqual(G.serializeState(a), G.serializeState(other), 'players are not interchangeable');
  assert.notEqual(G.serializeState(a), G.serializeState({ ...a, mapId: 'with-center' }));
});

test('undo restores everything, including after the game has ended', () => {
  const before = playAll(G.createGame('with-center'), `${SHUFFLE} AD JG DA`);
  const drawn = G.playMove(before, 'G', 'J');
  assert.equal(drawn.result.over, true);
  const undone = G.undoMove(drawn);
  for (const field of ['state', 'counts', 'result', 'moves', 'positions']) {
    assert.deepEqual(undone[field], before[field], field);
  }
  assert.equal(G.playMove(undone, 'G', 'J').result.reason, 'repetition', 'the draw recurs');
  assert.deepEqual(G.undoMove(drawn, 99), G.createGame('with-center'));
  assert.deepEqual(G.undoMove(G.createGame('with-center')), G.createGame('with-center'));
});

test('restarting and switching maps give a fresh game', () => {
  const played = playAll(G.createGame('with-center'), SHUFFLE);
  assert.equal(played.counts.get(G.serializeState(played.state)), 2);
  for (const id of MAP_IDS) {
    const fresh = G.createGame(id);
    assert.deepEqual(fresh.state, G.createInitialState(id));
    assert.deepEqual([fresh.moves.length, fresh.counts.size], [0, 1]);
  }
});

test('alternative rules can be plugged in', () => {
  const twofold = { ...STANDARD_RULES, id: 'twofold', repetitionLimit: 2 };
  assert.equal(playAll(G.createGame('with-center', twofold), SHUFFLE).result.reason, 'repetition');
});
