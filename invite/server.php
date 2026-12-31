<?php
/*
 * Invite server shared by the games. Plain HTTPS POST + JSON, no daemon: the
 * page polls "state" while a game is running. A game's api.php is just
 *
 *   require __DIR__ . '/../invite/server.php';
 *   serve_invites(game: 'my-game', cleanMove: fn($move, $player, $setup) => ...);
 *
 * Requests, and the reply to all of them (a snapshot, or ok:false with a code):
 *
 *   {action:"create", setup?}                  -> new room, caller is player 1
 *   {action:"join",   room, token?}            -> claim player 2, or rejoin with a token
 *   {action:"state",  room, token}
 *   {action:"move",   room, token, ply, move}
 *   {action:"resign", room, token}
 *
 * This file enforces who may move and when: two players, strictly alternating,
 * player 1 first. The rules of the game are checked by both browsers, which
 * refuse to apply illegal moves. Each room is one JSON file in the temp
 * directory, removed after INVITE_TTL seconds without a move.
 */
declare(strict_types=1);

const INVITE_TTL = 86400;   // 24 h
const INVITE_MAX_ROOMS = 500; // per game
const INVITE_MAX_MOVES = 2000;

function invite_reply(array $data, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data);
    exit;
}
function invite_fail(string $code, string $message, int $status = 400): never {
    invite_reply(['ok' => false, 'code' => $code, 'message' => $message], $status);
}

function invite_dir(string $game): string {
    $dir = sys_get_temp_dir() . '/' . $game . '-rooms-' . posix_geteuid();
    if (!is_dir($dir)) @mkdir($dir, 0700);
    clearstatcache();
    // The temp directory is shared: only trust a real directory that we own.
    if (is_link($dir) || !is_dir($dir) || fileowner($dir) !== posix_geteuid()) {
        invite_fail('storage', 'The server cannot store games right now.', 500);
    }
    return $dir;
}

function invite_snapshot(array $room, int $player): array {
    return [
        'ok' => true,
        'room' => $room['id'],
        'player' => $player,
        'token' => $player === 1 ? $room['host'] : $room['guest'],
        'setup' => $room['setup'],
        'moves' => $room['moves'],
        'resignedBy' => $room['resignedBy'],
        'opponentJoined' => $player === 2 || $room['guest'] !== null,
    ];
}

function invite_create(string $dir, mixed $setup): never {
    $count = 0;
    foreach (glob($dir . '/*.json') ?: [] as $file) {
        if (time() - (int) @filemtime($file) > INVITE_TTL) @unlink($file);
        else $count++;
    }
    if ($count >= INVITE_MAX_ROOMS) invite_fail('busy', 'Too many open games. Try again later.', 503);

    $room = ['id' => bin2hex(random_bytes(8)), 'setup' => $setup, 'host' => bin2hex(random_bytes(32)),
             'guest' => null, 'moves' => [], 'resignedBy' => null];
    if (@file_put_contents($dir . '/' . $room['id'] . '.json', json_encode($room), LOCK_EX) === false) {
        invite_fail('storage', 'The server cannot store games right now.', 500);
    }
    invite_reply(invite_snapshot($room, 1));
}

function invite_player(array $room, string $token): ?int {
    if ($token === '') return null;
    if (hash_equals($room['host'], $token)) return 1;
    if ($room['guest'] !== null && hash_equals($room['guest'], $token)) return 2;
    return null;
}

/* Apply one action to a room and return who the caller is. The caller holds an exclusive lock. */
function invite_update(array &$room, string $action, string $token, array $in, callable $cleanMove): int {
    $player = invite_player($room, $token);
    if ($action === 'join' && $player === null) {
        if ($token !== '') invite_fail('bad_token', 'That invite link is not yours.', 403);
        if ($room['guest'] !== null) invite_fail('room_full', 'This game already has two players.', 409);
        $room['guest'] = bin2hex(random_bytes(32));
        return 2;
    }
    if ($player === null) invite_fail('bad_token', 'You are not a player in this game.', 403);
    if ($action === 'join' || $action === 'state') return $player;

    if ($room['resignedBy'] !== null) invite_fail('game_over', 'The game is over.', 409);
    if ($action === 'resign') {
        $room['resignedBy'] = $player;
        return $player;
    }

    // move
    $ply = count($room['moves']);
    if ($room['guest'] === null) invite_fail('no_opponent', 'Wait for your opponent to join.', 409);
    if (($in['ply'] ?? null) !== $ply) invite_fail('out_of_sync', 'The board was out of date. Try again.', 409);
    if (($ply % 2) + 1 !== $player) invite_fail('not_your_turn', 'It is not your turn.', 409);
    if ($ply >= INVITE_MAX_MOVES) invite_fail('too_long', 'This game is too long.', 409);
    $move = is_array($in['move'] ?? null) ? $cleanMove($in['move'], $player, $room['setup']) : null;
    if ($move === null) invite_fail('invalid_move', 'That is not a legal move.');
    $room['moves'][] = $move;
    return $player;
}

/*
 * Handle the current request.
 *
 *   $game        Short unique name ([a-z0-9-]); names the storage directory.
 *   $cleanMove   (array $move, int $player, mixed $setup): ?array. Check the
 *                shape of a move and return only the fields to store, or null
 *                to reject it. The input is untrusted.
 *   $validSetup  (mixed $setup): bool. Check what the host chose before the
 *                game, such as a map. By default there is nothing to choose.
 */
function serve_invites(string $game, callable $cleanMove, ?callable $validSetup = null): never {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') invite_fail('method', 'POST only.', 405);
    $in = json_decode((string) file_get_contents('php://input', false, null, 0, 4096), true);
    if (!is_array($in)) invite_fail('bad_json', 'Bad request.');
    $action = $in['action'] ?? null;
    if ($action === 'create') {
        $setup = $in['setup'] ?? null;
        if (!($validSetup ? $validSetup($setup) : $setup === null)) invite_fail('bad_setup', 'Unknown game settings.');
        invite_create(invite_dir($game), $setup);
    }
    if (!in_array($action, ['join', 'state', 'move', 'resign'], true)) invite_fail('bad_action', 'Unknown action.');

    $id = $in['room'] ?? null;
    $token = $in['token'] ?? '';
    if (!is_string($id) || !is_string($token)) invite_fail('bad_request', 'Bad request.');
    $file = preg_match('/\A[0-9a-f]{16}\z/', $id) ? invite_dir($game) . '/' . $id . '.json' : null;
    $fh = $file !== null && is_file($file) ? @fopen($file, 'r+') : false;
    if (!$fh) invite_fail('room_not_found', 'That invite does not exist any more.', 404);

    flock($fh, LOCK_EX);
    $before = stream_get_contents($fh);
    $room = json_decode((string) $before, true);
    // Rooms without "setup" were made by an older version of this file.
    if (!is_array($room) || !array_key_exists('setup', $room)) {
        invite_fail('room_not_found', 'That invite does not exist any more.', 404);
    }
    $player = invite_update($room, $action, $token, $in, $cleanMove);
    $after = json_encode($room);
    if ($after !== $before) {
        rewind($fh);
        // Rooms only ever grow, so overwriting in place never leaves a tail; truncate anyway.
        if (fwrite($fh, $after) !== strlen($after) || !ftruncate($fh, strlen($after)) || !fflush($fh)) {
            invite_fail('storage', 'The server cannot store games right now.', 500);
        }
    }
    flock($fh, LOCK_UN);
    invite_reply(invite_snapshot($room, $player));
}
