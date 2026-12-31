import test from 'node:test';
import assert from 'node:assert/strict';
import { VARIANT_MAPS, DEFAULT_VARIANT, createInitialSim, legalMoves, applySim, getSimResult, winnerOf }
  from '../analysis/variants-core.mjs';

const V = overrides => ({ ...DEFAULT_VARIANT, ...overrides });
const play = (state, variant, from, to) => {
  const move = legalMoves(state, variant).find(m => m.from === from && m.to === to);
  assert.ok(move, `expected ${from}-${to} to be legal`);
  return applySim(state, move, variant);
};

test('variant maps include the shipped maps and the new designs', () => {
  assert.deepEqual(Object.keys(VARIANT_MAPS).sort(),
    ['double-bridge', 'grid-5x3', 'hub', 'poison-centre', 'tilted', 'wide', 'with-center', 'without-center']);
  assert.equal(VARIANT_MAPS['grid-5x3'].vertices.length, 15);
  assert.ok(VARIANT_MAPS['poison-centre'].hazards.includes('M'));
});

test('standard variant matches the shipped opening', () => {
  const s = createInitialSim(VARIANT_MAPS['with-center']);
  assert.deepEqual(legalMoves(s).map(m => `${m.from}-${m.to}`), ['A-D', 'C-F']);
  assert.equal(getSimResult(s).over, false);
});

test('no-backtrack bans the immediate reversal only', () => {
  const variant = V({ noBacktrack: true });
  let s = play(createInitialSim(VARIANT_MAPS['without-center']), variant, 'A', 'D');
  s = play(s, variant, 'L', 'I'); // P2 moves elsewhere
  assert.equal(legalMoves(s, variant).some(m => m.from === 'D' && m.to === 'A'), false);
  assert.equal(legalMoves(s, variant).some(m => m.from === 'D' && m.to === 'E'), true);
});

test('shuttle-delete removes the piece on the second consecutive reversal', () => {
  const variant = V({ shuttleDelete: true });
  let s = createInitialSim(VARIANT_MAPS['without-center']);
  s = play(s, variant, 'A', 'D');   // P1
  s = play(s, variant, 'L', 'I');   // P2
  s = play(s, variant, 'D', 'A');   // first reversal
  s = play(s, variant, 'I', 'L');   // P2
  const before = s.pieces.length;
  s = play(s, variant, 'A', 'D');   // second reversal: deleted instead of moving
  assert.equal(s.pieces.length, before - 1);
  assert.equal(s.pieces.some(p => p.player === 1 && p.vertex === 'D'), false);
  assert.equal(s.pieces.some(p => p.player === 1 && p.vertex === 'A'), false);
});

test('capture removes the opponent piece and can clear the home guard', () => {
  const variant = V({ capture: true });
  // P1 piece on A next to P2 piece on B (P1's home); P1 captures it.
  // Move P1's own B piece aside to D so B holds only the P2 guard.
  const s0 = createInitialSim(VARIANT_MAPS['without-center']);
  const s = { ...s0, pieces: s0.pieces.map(p => p.id === 'p1-1' ? { ...p, vertex: 'A' }
    : p.id === 'p1-2' ? { ...p, vertex: 'D' }
    : p.id === 'p2-3' ? { ...p, vertex: 'B' } : p) };
  assert.equal(legalMoves(s, variant).some(m => m.from === 'A' && m.to === 'B' && m.captures), true);
  const after = play(s, variant, 'A', 'B');
  assert.equal(after.pieces.some(p => p.player === 2 && p.vertex === 'B'), false);
  assert.equal(winnerOf(after), null, 'capturing the guard is not itself a win');
});

test('captureExtraTurn keeps the turn with the capturing player', () => {
  const variant = V({ capture: true, captureExtraTurn: true });
  const s0 = createInitialSim(VARIANT_MAPS['without-center']);
  const s = { ...s0, pieces: s0.pieces.map(p => p.id === 'p1-1' ? { ...p, vertex: 'A' }
    : p.id === 'p1-2' ? { ...p, vertex: 'D' }
    : p.id === 'p2-3' ? { ...p, vertex: 'B' } : p) };
  assert.equal(play(s, variant, 'A', 'B').currentPlayer, 1);
});

test('no-revisit and edge-once forbid going back over old ground', () => {
  const variant = V({ noRevisit: true });
  let s = play(createInitialSim(VARIANT_MAPS['without-center']), variant, 'A', 'D');
  s = play(s, variant, 'L', 'I');
  assert.equal(legalMoves(s, variant).some(m => m.from === 'D' && m.to === 'A'), false);
  const once = V({ edgeOnce: true });
  let t = play(createInitialSim(VARIANT_MAPS['without-center']), once, 'A', 'D');
  t = play(t, once, 'L', 'I');
  assert.equal(legalMoves(t, once).some(m => m.from === 'D' && m.to === 'A'), false);
});

test('one-way bridges: P1 crosses only downwards, P2 only upwards', () => {
  const variant = V({ oneWayBridges: true });
  const s0 = createInitialSim(VARIANT_MAPS['without-center']);
  // P1 piece at H (far side of the E-H bridge) may not go back to E.
  const s = { ...s0, pieces: s0.pieces.map(p => p.id === 'p1-1' ? { ...p, vertex: 'H' } : p) };
  assert.equal(legalMoves(s, variant).some(m => m.from === 'H' && m.to === 'E'), false);
  assert.equal(legalMoves(s, variant).some(m => m.from === 'H' && m.to === 'G'), true);
});

test('hazard vertex deletes a landing piece', () => {
  const s0 = createInitialSim(VARIANT_MAPS['poison-centre']);
  const s = { ...s0, pieces: s0.pieces.map(p => p.id === 'p1-1' ? { ...p, vertex: 'E' } : p) };
  const after = play(s, {}, 'E', 'M');
  assert.equal(after.pieces.some(p => p.vertex === 'M'), false);
  assert.equal(after.pieces.length, 5);
});

test('sudden death decides by closest piece after the ply limit', () => {
  const variant = V({ plyLimit: 1 });
  const s = play(createInitialSim(VARIANT_MAPS['without-center']), variant, 'A', 'D');
  const result = getSimResult(s, variant);
  assert.equal(result.over, true);
  assert.equal(result.reason, 'ply-limit');
});
