/* Runs the games' api.php files under PHP's built-in server with a private temp directory. */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const skip = spawnSync('php', ['-v']).status === 0 ? false : 'php is not installed';
const port = 20000 + (process.pid % 20000);
const root = fileURLToPath(new URL('../..', import.meta.url));
let server, temp;

before(async () => {
  if (skip) return;
  temp = mkdtempSync(join(tmpdir(), 'invite-test-'));
  server = spawn('php', ['-d', `sys_temp_dir=${temp}`, '-S', `127.0.0.1:${port}`, '-t', root], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    try { await fetch(`http://127.0.0.1:${port}/`); return; } catch { await new Promise(r => setTimeout(r, 50)); }
  }
  throw new Error('php did not start');
});
after(() => {
  server?.kill();
  if (temp) rmSync(temp, { recursive: true, force: true });
});

const GAMES = [
  { name: 'chess', path: 'kinghunt-9d4e2f7a', setup: null, badSetup: 'anything',
    first: { from: 52, to: 36, promotion: null }, second: { from: 12, to: 28, promotion: null },
    bad: [{ from: 52, to: 64 }, { from: 52, to: 52 }, { from: '52', to: 36 }, { from: 8, to: 0, promotion: 'q' }] },
  { name: 'Graph Duel', path: 'graphduel-162429be', setup: 'without-center', badSetup: 'nowhere',
    first: { from: 'A', to: 'D' }, second: { from: 'J', to: 'G' },
    bad: [{ from: 'E', to: 'M' }, { from: 'A', to: 'A' }, { from: ['A'], to: 'D' }, {}] },
  { name: 'Connect 4', path: 'connect4-6e485548', setup: null, badSetup: 'anything',
    first: { column: 3 }, second: { column: 0 },
    bad: [{ column: 7 }, { column: -1 }, { column: '3' }, { column: 3.5 }, {}] },
];
const caller = path => async body => (await fetch(`http://127.0.0.1:${port}/${path}/api.php`,
  { method: 'POST', body: JSON.stringify(body) })).json();

for (const game of GAMES) {
  test(`${game.name}: create, join, move, resign`, { skip }, async () => {
    const call = caller(game.path);
    assert.equal((await call({ action: 'create', setup: game.badSetup })).code, 'bad_setup');
    const host = await call({ action: 'create', setup: game.setup });
    assert.deepEqual([host.ok, host.player, host.setup, host.opponentJoined], [true, 1, game.setup, false]);
    const { room } = host;
    const move = (who, ply, m) => call({ action: 'move', room, token: who.token, ply, move: m });

    assert.equal((await move(host, 0, game.first)).code, 'no_opponent');
    const guest = await call({ action: 'join', room });
    assert.deepEqual([guest.player, guest.setup], [2, game.setup]);
    assert.notEqual(guest.token, host.token);
    assert.equal((await call({ action: 'join', room })).code, 'room_full');
    assert.equal((await call({ action: 'join', room, token: guest.token })).player, 2, 'rejoin');
    assert.equal((await call({ action: 'state', room, token: 'x' })).code, 'bad_token');

    assert.equal((await move(guest, 0, game.second)).code, 'not_your_turn');
    for (const bad of [...game.bad, null, 'x']) assert.equal((await move(host, 0, bad)).code, 'invalid_move');
    assert.equal((await move(host, 0, { ...game.first, extra: 'not stored' })).ok, true);
    assert.equal((await move(host, 0, game.first)).code, 'out_of_sync');
    assert.equal((await move(guest, 1, game.second)).ok, true);
    const state = await call({ action: 'state', room, token: host.token });
    assert.deepEqual(state.moves, [game.first, game.second]);

    assert.equal((await call({ action: 'resign', room, token: guest.token })).resignedBy, 2);
    assert.equal((await move(host, 2, game.first)).code, 'game_over');
  });
}

test('games do not share rooms, and bad requests are refused', { skip }, async () => {
  const [chess, graph] = GAMES.map(g => caller(g.path));
  const host = await chess({ action: 'create' });
  assert.equal((await graph({ action: 'state', room: host.room, token: host.token })).code, 'room_not_found');
  assert.equal((await chess({ action: 'state', room: '../../etc/passwd', token: 'x' })).code, 'room_not_found');
  assert.equal((await chess({ action: 'dance' })).code, 'bad_action');
  assert.equal((await chess('hello')).code, 'bad_json');
});
