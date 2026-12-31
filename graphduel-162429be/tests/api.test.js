/* Runs api.php under PHP's built-in server with a private temp directory. */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const skip = spawnSync('php', ['-v']).status === 0 ? false : 'php is not installed';
const port = 20000 + (process.pid % 20000);
let server, temp;

before(async () => {
  if (skip) return;
  temp = mkdtempSync(join(tmpdir(), 'graphduel-test-'));
  server = spawn('php', ['-d', `sys_temp_dir=${temp}`, '-S', `127.0.0.1:${port}`, '-t', fileURLToPath(new URL('..', import.meta.url))], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    try { await fetch(`http://127.0.0.1:${port}/api.php`); return; } catch { await new Promise(r => setTimeout(r, 50)); }
  }
  throw new Error('php did not start');
});
after(() => {
  server?.kill();
  if (temp) rmSync(temp, { recursive: true, force: true });
});

const call = async body => (await fetch(`http://127.0.0.1:${port}/api.php`, { method: 'POST', body: JSON.stringify(body) })).json();

test('an invite game: create, join, move, resign', { skip }, async () => {
  assert.equal((await call({ action: 'create', map: 'nowhere' })).code, 'bad_map');
  const host = await call({ action: 'create', map: 'without-center' });
  assert.deepEqual([host.ok, host.player, host.map, host.opponentJoined], [true, 1, 'without-center', false]);
  const { room } = host;
  const move = (who, ply, from, to) => call({ action: 'move', room, token: who.token, ply, from, to });

  assert.equal((await move(host, 0, 'A', 'D')).code, 'no_opponent');
  const guest = await call({ action: 'join', room });
  assert.deepEqual([guest.player, guest.map], [2, 'without-center']);
  assert.equal((await call({ action: 'join', room })).code, 'room_full');
  assert.equal((await call({ action: 'join', room, token: guest.token })).player, 2, 'rejoin');
  assert.equal((await call({ action: 'state', room, token: 'x' })).code, 'bad_token');

  assert.equal((await move(guest, 0, 'J', 'G')).code, 'not_your_turn');
  assert.equal((await move(host, 0, 'E', 'M')).code, 'invalid_move', 'no M on this map');
  assert.equal((await move(host, 0, ['A'], 'D')).code, 'invalid_move');
  assert.equal((await move(host, 0, 'A', 'D')).ok, true);
  assert.equal((await move(host, 0, 'A', 'D')).code, 'out_of_sync');
  const state = await call({ action: 'state', room, token: guest.token });
  assert.deepEqual(state.moves, [{ from: 'A', to: 'D' }]);

  assert.equal((await call({ action: 'resign', room, token: guest.token })).resignedBy, 2);
  assert.equal((await move(guest, 1, 'J', 'G')).code, 'game_over');
  assert.equal((await call({ action: 'state', room: '../../etc/passwd', token: 'x' })).code, 'room_not_found');
});
