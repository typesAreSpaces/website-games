import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, getMap } from '../js/maps.js';
import { STANDARD_RULES, CAPTURE_RULES, NO_BACKTRACK_RULES, CAPTURE_NO_BACKTRACK_RULES, RULES, getRules } from '../js/rules.js';
import * as G from '../js/engine.js';

const MAP_IDS = ['with-center', 'without-center'];

/* Any position, including ones that are awkward to reach by playing. */
const position = (player1, player2, currentPlayer = 1, mapId = 'without-center', prev = {}) =>
  ({ mapId, player1, player2, currentPlayer, moveCount: 0, prev });
const playAll = (game, line) =>
  line.split(' ').reduce((g, m) => G.playMove(g, m[0], m[1]), game);
/* Both sides step out and back: the starting position recurs every 4 moves. */
const SHUFFLE = 'AD JG DA GJ';

test('both maps start correctly', () => {
  for (const id of MAP_IDS) {
    assert.deepEqual(G.createInitialState(id),
      { mapId: id, player1: ['A', 'B', 'C'], player2: ['J', 'K', 'L'], currentPlayer: 1, moveCount: 0, prev: {} });
    assert.equal(G.createGame(id).result.over, false);
  }
  assert.throws(() => G.createInitialState('nowhere'), RangeError);
});

test('vertex counts, edge counts and adjacency', () => {
  const common = { A: 'BD', B: 'AC', C: 'BF', D: 'AE', F: 'CE', G: 'HJ', I: 'HL', J: 'GK', K: 'JL', L: 'IK' };
  const expected = {
    'with-center': { counts: [13, 14], homes: { 1: 'B', 2: 'K' }, starts: { 1: ['A', 'B', 'C'], 2: ['J', 'K', 'L'] } },
    'without-center': { counts: [12, 13], homes: { 1: 'B', 2: 'K' }, starts: { 1: ['A', 'B', 'C'], 2: ['J', 'K', 'L'] } },
    'double-bridge': { counts: [12, 14], homes: { 1: 'B', 2: 'K' }, starts: { 1: ['A', 'B', 'C'], 2: ['J', 'K', 'L'] } },
    'wide': { counts: [12, 17], homes: { 1: 'B', 2: 'K' }, starts: { 1: ['A', 'B', 'C'], 2: ['J', 'K', 'L'] } },
    'hub': { counts: [13, 18], homes: { 1: 'B', 2: 'K' }, starts: { 1: ['A', 'B', 'C'], 2: ['J', 'K', 'L'] } },
    'grid-5x3': { counts: [15, 22], homes: { 1: 'B', 2: 'N' }, starts: { 1: ['A', 'B', 'C'], 2: ['M', 'N', 'O'] } },
    'tilted': { counts: [12, 14], homes: { 1: 'B', 2: 'K' }, starts: { 1: ['A', 'B', 'C'], 2: ['J', 'K', 'L'] } },
  };
  const adjacency = {
    'with-center': { ...common, E: 'DFM', M: 'EH', H: 'GIM' },
    'without-center': { ...common, E: 'DFH', H: 'EGI' },
    'double-bridge': { ...common, E: 'DFH', H: 'EGI', F: 'CEI', I: 'FHL' },
    'wide': { ...common, A: 'BDE', C: 'BEF', E: 'ACDFH', H: 'EGIJL', J: 'GHK', L: 'HIK' },
    'hub': { ...common, E: 'DFM', H: 'GIM', D: 'AEM', F: 'CEM', G: 'HJM', I: 'HLM', M: 'DEFGHI' },
    'grid-5x3': {
      A: 'BD', B: 'ACE', C: 'BF', D: 'AEG', E: 'BDFH', F: 'CEI', G: 'DHJ',
      H: 'EGIK', I: 'FHL', J: 'GKM', K: 'HJLN', L: 'IKO', M: 'JN', N: 'KMO', O: 'LN',
    },
    'tilted': { ...common, E: 'DFH', H: 'DEGI', D: 'AEH' },
  };
  assert.deepEqual(Object.keys(MAPS).sort(), Object.keys(expected).sort());
  for (const map of Object.values(MAPS)) {
    assert.deepEqual([map.vertices.length, map.edges.length], expected[map.id].counts, map.id);
    const actual = Object.fromEntries(Object.entries(map.adjacency).map(([v, n]) => [v, n.join('')]));
    assert.deepEqual(actual, adjacency[map.id], map.id);
    assert.deepEqual(map.homes, expected[map.id].homes, map.id);
    assert.deepEqual(map.starts, expected[map.id].starts, map.id);
    assert.deepEqual(G.createInitialState(map.id),
      { mapId: map.id, player1: map.starts[1], player2: map.starts[2], currentPlayer: 1, moveCount: 0, prev: {} }, map.id);
    assert.equal(G.createGame(map.id).result.over, false, map.id);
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

test('rules lookup knows all four combinations', () => {
  assert.equal(getRules('standard'), STANDARD_RULES);
  assert.equal(getRules('capture'), CAPTURE_RULES);
  assert.equal(getRules('no-backtrack'), NO_BACKTRACK_RULES);
  assert.equal(getRules('capture-no-backtrack'), CAPTURE_NO_BACKTRACK_RULES);
  assert.deepEqual(Object.keys(RULES).sort(),
    ['capture', 'capture-no-backtrack', 'no-backtrack', 'standard']);
  assert.throws(() => getRules('capture+extra-turn'), RangeError);
  assert.throws(() => getRules('fivefold'), RangeError);
  assert.equal(STANDARD_RULES.capture, false);
  assert.equal(STANDARD_RULES.noBacktrack, false);
  assert.equal(CAPTURE_RULES.capture, true);
  assert.equal(CAPTURE_RULES.noBacktrack, false);
  assert.equal(NO_BACKTRACK_RULES.capture, false);
  assert.equal(NO_BACKTRACK_RULES.noBacktrack, true);
  assert.equal(CAPTURE_NO_BACKTRACK_RULES.capture, true);
  assert.equal(CAPTURE_NO_BACKTRACK_RULES.noBacktrack, true);
});

test('capture: moving onto an opponent piece removes it, own pieces still block', () => {
  const s = position(['A', 'B', 'E'], ['H', 'K', 'L']);
  // Standard rejects the occupied destination; capture allows it.
  assert.equal(G.isLegalMove(s, 'E', 'H'), false);
  assert.equal(G.isLegalMove(s, 'E', 'H', CAPTURE_RULES), true);
  assert.equal(G.isLegalMove(s, 'A', 'B', CAPTURE_RULES), false, 'own piece');
  assert.deepEqual(G.getLegalMovesForPiece(s, 'E', CAPTURE_RULES), ['D', 'F', 'H']);
  const next = G.applyMove(s, 'E', 'H', CAPTURE_RULES);
  assert.deepEqual(next.player1, ['A', 'B', 'H']);
  assert.deepEqual(next.player2, ['K', 'L'], 'captured piece is gone');
  assert.equal(next.currentPlayer, 2, 'no extra turn after a capture');
  assert.equal(next.moveCount, 1);
  assert.deepEqual(G.getGameResult(next, 1, CAPTURE_RULES), { over: false, winner: null, reason: null });
  // A game created with capture rules plays through playMove.
  const game = G.playMove(G.createGame('without-center', CAPTURE_RULES), 'A', 'D');
  assert.equal(game.state.currentPlayer, 2);
  assert.equal(game.rules, CAPTURE_RULES);
});

test('capture: capturing every opponent piece wins by elimination', () => {
  // Player 2 has a single piece on H, adjacent to E.
  const s = position(['A', 'B', 'E'], ['H'], 1);
  assert.deepEqual(G.getGameResult(s, 1, CAPTURE_RULES), { over: false, winner: null, reason: null });
  const next = G.applyMove(s, 'E', 'H', CAPTURE_RULES);
  assert.deepEqual(next.player2, []);
  assert.deepEqual(G.getGameResult(next, 1, CAPTURE_RULES),
    { over: true, winner: 1, reason: 'elimination' });
  // Symmetric case for player 2.
  const s2 = position(['H'], ['G', 'K', 'L'], 2);
  const next2 = G.applyMove(s2, 'G', 'H', CAPTURE_RULES);
  assert.deepEqual(G.getGameResult(next2, 1, CAPTURE_RULES),
    { over: true, winner: 2, reason: 'elimination' });
});

test('capture: reaching the home still wins and takes precedence over elimination', () => {
  // J -> K captures the last opponent piece on K, which is also P2's home.
  const s = position(['A', 'B', 'J'], ['K'], 1);
  const next = G.applyMove(s, 'J', 'K', CAPTURE_RULES);
  assert.deepEqual(next.player2, []);
  assert.deepEqual(G.getGameResult(next, 1, CAPTURE_RULES),
    { over: true, winner: 1, reason: 'home-reached' });
  // Home win with other opponent pieces still on the board is home-reached too.
  const other = G.applyMove(position(['A', 'B', 'J'], ['G', 'H', 'L'], 1), 'J', 'K', CAPTURE_RULES);
  assert.deepEqual(G.getGameResult(other, 1, CAPTURE_RULES),
    { over: true, winner: 1, reason: 'home-reached' });
});

test('capture: a piece on its own home can be captured', () => {
  // The standard defence: P2 sits on K. Under capture, J -> K removes it
  // (and wins by home), so sitting on home is no longer safe.
  const s = position(['A', 'B', 'J'], ['G', 'K', 'L'], 1);
  assert.equal(G.isLegalMove(s, 'J', 'K', CAPTURE_RULES), true);
  assert.equal(G.isLegalMove(s, 'J', 'K'), false);
});

test('grid-5x3: home win uses N, not K', () => {
  // P1 piece on M is adjacent to N (P2's home on this map).
  const next = G.applyMove(position(['A', 'B', 'M'], ['K', 'O', 'L'], 1, 'grid-5x3'), 'M', 'N');
  assert.deepEqual(G.getGameResult(next), { over: true, winner: 1, reason: 'home-reached' });
  // P2 piece on E is adjacent to B (P1's home).
  const next2 = G.applyMove(position(['A', 'C', 'D'], ['E', 'K', 'L'], 2, 'grid-5x3'), 'E', 'B');
  assert.deepEqual(G.getGameResult(next2), { over: true, winner: 2, reason: 'home-reached' });
});

test('no-backtrack: a piece may not immediately reverse its last move', () => {
  let g = G.createGame('without-center', NO_BACKTRACK_RULES);
  g = G.playMove(g, 'A', 'D');
  assert.deepEqual(g.state.prev, { D: 'A' }, 'the moved piece remembers where it came from');
  g = G.playMove(g, 'J', 'G');
  assert.deepEqual(g.state.prev, { D: 'A', G: 'J' });
  // The piece on D may go forward to E, but not straight back to A.
  assert.equal(G.isLegalMove(g.state, 'D', 'A', NO_BACKTRACK_RULES), false);
  assert.equal(G.isLegalMove(g.state, 'D', 'A'), true, 'standard rules still allow the reversal');
  assert.equal(G.isLegalMove(g.state, 'D', 'E', NO_BACKTRACK_RULES), true);
  assert.deepEqual(G.getLegalMovesForPiece(g.state, 'D', NO_BACKTRACK_RULES), ['E']);
  assert.deepEqual(G.getLegalMoves(g.state, NO_BACKTRACK_RULES),
    [{ from: 'B', to: 'A' }, { from: 'C', to: 'F' }, { from: 'D', to: 'E' }]);
  assert.equal(G.canPlay(g, 'D', 'A'), false);
  assert.throws(() => G.playMove(g, 'D', 'A'), RangeError);
  // Moving forward updates the trail: E may not go straight back to D either.
  g = G.playMove(g, 'D', 'E');
  assert.deepEqual(g.state.prev, { E: 'D', G: 'J' });
  g = G.playMove(g, 'G', 'H');
  assert.deepEqual(G.getLegalMovesForPiece(g.state, 'E', NO_BACKTRACK_RULES), ['F'],
    'H is occupied, and D is the banned reversal');
});

test('no-backtrack: only the last vertex is banned, not the whole history', () => {
  // Piece on D came from E, so A is legal again; only E is banned.
  const fromE = position(['D', 'B', 'C'], ['J', 'K', 'L'], 1, 'without-center', { D: 'E' });
  assert.deepEqual(G.getLegalMovesForPiece(fromE, 'D', NO_BACKTRACK_RULES), ['A']);
  // A piece that has not moved has no trail and moves normally.
  const fresh = position(['A', 'B', 'C'], ['J', 'K', 'L'], 1, 'without-center');
  assert.deepEqual(G.getLegalMovesForPiece(fresh, 'A', NO_BACKTRACK_RULES), ['D']);
  // The ban follows the piece, not the vertex: an unmoved piece on D is free.
  const unmoved = position(['D', 'B', 'C'], ['J', 'K', 'L'], 1, 'without-center');
  assert.deepEqual(G.getLegalMovesForPiece(unmoved, 'D', NO_BACKTRACK_RULES), ['A', 'E']);
});

test('no-backtrack: undo restores the prev trail', () => {
  const played = playAll(G.createGame('without-center', NO_BACKTRACK_RULES), 'AD JG DE');
  assert.deepEqual(played.state.prev, { E: 'D', G: 'J' });
  const undone = G.undoMove(played);
  assert.deepEqual(undone.state.prev, { D: 'A', G: 'J' }, 'the trail is taken back with the move');
  assert.equal(G.isLegalMove(undone.state, 'D', 'A', NO_BACKTRACK_RULES), false);
  assert.deepEqual(G.undoMove(played, 99).state.prev, {}, 'undoing everything clears the trail');
});

test('no-backtrack: repetition is about occupancy, not the prev trail', () => {
  const a = position(['D', 'B', 'C'], ['J', 'K', 'L'], 1, 'without-center', { D: 'A' });
  const b = position(['D', 'B', 'C'], ['J', 'K', 'L'], 1, 'without-center', { D: 'E' });
  assert.equal(G.serializeState(a), G.serializeState(b));
  assert.equal(G.serializeState(a), 'without-center|B,C,D|J,K,L|1');
});

test('capture + no-backtrack: capture is legal, but the capture cannot be reversed', () => {
  const s = position(['A', 'B', 'E'], ['H', 'K', 'L'], 1, 'without-center', { E: 'D' });
  assert.equal(G.isLegalMove(s, 'E', 'H', CAPTURE_NO_BACKTRACK_RULES), true);
  const next = G.applyMove(s, 'E', 'H', CAPTURE_NO_BACKTRACK_RULES);
  assert.deepEqual(next.player2, ['K', 'L'], 'the captured piece is gone');
  assert.deepEqual(next.prev, { H: 'E' }, 'captured piece trail removed, capturer remembers E');
  assert.equal(next.currentPlayer, 2, 'no extra turn after a capture');
  // P2 steps aside, then P1 may not bounce straight back to E.
  const after = G.applyMove(next, 'L', 'I', CAPTURE_NO_BACKTRACK_RULES);
  assert.equal(G.isLegalMove(after, 'H', 'E', CAPTURE_NO_BACKTRACK_RULES), false);
  assert.equal(G.isLegalMove(after, 'H', 'E', CAPTURE_RULES), true, 'capture alone allows the bounce');
  assert.deepEqual(G.getLegalMovesForPiece(after, 'H', CAPTURE_NO_BACKTRACK_RULES), ['G', 'I'],
    'only the immediate reversal is banned; I may be captured instead');
});

test('capture + no-backtrack: capturing the last piece still wins by elimination', () => {
  const s = position(['A', 'B', 'E'], ['H'], 1, 'without-center', { E: 'D' });
  const next = G.applyMove(s, 'E', 'H', CAPTURE_NO_BACKTRACK_RULES);
  assert.deepEqual(G.getGameResult(next, 1, CAPTURE_NO_BACKTRACK_RULES),
    { over: true, winner: 1, reason: 'elimination' });
});
