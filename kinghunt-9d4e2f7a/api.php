<?php
/*
 * Invite API for the chess game. Plain HTTPS POST + JSON, no daemon needed:
 * the page polls "state" while an online game is running.
 *
 *   {action:"create"}                              -> new room, caller is White
 *   {action:"join",  room, token?}                 -> claim Black, or rejoin with a token
 *   {action:"state", room, token}                  -> current game
 *   {action:"move",  room, token, ply, from, to, promotion?}
 *   {action:"resign",room, token}
 *
 * This file enforces who may move and when. Chess legality is checked by both
 * browsers with the engine in index.html, which refuse to apply illegal moves.
 * Each room is one JSON file in the temp directory, removed after ROOM_TTL
 * seconds without a move.
 */
declare(strict_types=1);

const ROOM_TTL = 86400;   // 24 h
const MAX_ROOMS = 500;
const MAX_MOVES = 2000;

function reply(array $data, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data);
    exit;
}
function fail(string $code, string $message, int $status = 400): void {
    reply(['ok' => false, 'code' => $code, 'message' => $message], $status);
}

function rooms_dir(): string {
    $dir = sys_get_temp_dir() . '/kinghunt-rooms-' . posix_geteuid();
    if (!is_dir($dir)) @mkdir($dir, 0700);
    clearstatcache();
    // The temp directory is shared: only trust a real directory that we own.
    if (is_link($dir) || !is_dir($dir) || fileowner($dir) !== posix_geteuid()) {
        fail('storage', 'The server cannot store games right now.', 500);
    }
    return $dir;
}

function snapshot(array $room, string $color): array {
    return [
        'ok' => true,
        'room' => $room['id'],
        'color' => $color,
        'token' => $color === 'w' ? $room['host'] : $room['guest'],
        'moves' => $room['moves'],
        'resignedBy' => $room['resignedBy'],
        'opponentJoined' => $color === 'b' || $room['guest'] !== null,
    ];
}

function create_room(): void {
    $dir = rooms_dir();
    $count = 0;
    foreach (glob($dir . '/*.json') ?: [] as $file) {
        if (time() - (int) @filemtime($file) > ROOM_TTL) @unlink($file);
        else $count++;
    }
    if ($count >= MAX_ROOMS) fail('busy', 'Too many open games. Try again later.', 503);

    $room = ['id' => bin2hex(random_bytes(8)), 'host' => bin2hex(random_bytes(32)),
             'guest' => null, 'moves' => [], 'resignedBy' => null];
    if (@file_put_contents($dir . '/' . $room['id'] . '.json', json_encode($room), LOCK_EX) === false) {
        fail('storage', 'The server cannot store games right now.', 500);
    }
    reply(snapshot($room, 'w'));
}

function color_for(array $room, string $token): ?string {
    if ($token === '') return null;
    if (hash_equals($room['host'], $token)) return 'w';
    if ($room['guest'] !== null && hash_equals($room['guest'], $token)) return 'b';
    return null;
}

/* Apply one action to a room. The caller holds an exclusive lock. */
function update_room(array &$room, string $action, string $token, array $in): string {
    $color = color_for($room, $token);
    if ($action === 'join' && $color === null) {
        if ($token !== '') fail('bad_token', 'That invite link is not yours.', 403);
        if ($room['guest'] !== null) fail('room_full', 'This game already has two players.', 409);
        $room['guest'] = bin2hex(random_bytes(32));
        return 'b';
    }
    if ($color === null) fail('bad_token', 'You are not a player in this game.', 403);
    if ($action === 'join' || $action === 'state') return $color;

    if ($room['resignedBy'] !== null) fail('game_over', 'The game is over.', 409);
    if ($action === 'resign') {
        $room['resignedBy'] = $color;
        return $color;
    }

    // move
    $ply = count($room['moves']);
    if ($room['guest'] === null) fail('no_opponent', 'Wait for your opponent to join.', 409);
    if (($in['ply'] ?? null) !== $ply) fail('out_of_sync', 'The board was out of date. Try again.', 409);
    if (($ply % 2 === 0 ? 'w' : 'b') !== $color) fail('not_your_turn', 'It is not your turn.', 409);
    if ($ply >= MAX_MOVES) fail('too_long', 'This game is too long.', 409);
    $from = $in['from'] ?? null;
    $to = $in['to'] ?? null;
    $promotion = $in['promotion'] ?? null;
    $pieces = $color === 'w' ? ['Q', 'R', 'B', 'N'] : ['q', 'r', 'b', 'n'];
    if (!is_int($from) || !is_int($to) || $from < 0 || $from > 63 || $to < 0 || $to > 63 ||
        $from === $to || ($promotion !== null && !in_array($promotion, $pieces, true))) {
        fail('invalid_move', 'That is not a legal move.');
    }
    $room['moves'][] = ['from' => $from, 'to' => $to, 'promotion' => $promotion];
    return $color;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') fail('method', 'POST only.', 405);
$in = json_decode((string) file_get_contents('php://input', false, null, 0, 4096), true);
if (!is_array($in)) fail('bad_json', 'Bad request.');
$action = $in['action'] ?? null;
if ($action === 'create') create_room();
if (!in_array($action, ['join', 'state', 'move', 'resign'], true)) fail('bad_action', 'Unknown action.');

$id = $in['room'] ?? null;
$token = $in['token'] ?? '';
if (!is_string($id) || !is_string($token)) fail('bad_request', 'Bad request.');
$file = preg_match('/\A[0-9a-f]{16}\z/', $id) ? rooms_dir() . '/' . $id . '.json' : null;
$fh = $file !== null && is_file($file) ? @fopen($file, 'r+') : false;
if (!$fh) fail('room_not_found', 'That invite does not exist any more.', 404);

flock($fh, LOCK_EX);
$before = stream_get_contents($fh);
$room = json_decode((string) $before, true);
if (!is_array($room)) fail('room_not_found', 'That invite does not exist any more.', 404);
$color = update_room($room, $action, $token, $in);
$after = json_encode($room);
if ($after !== $before) {
    rewind($fh);
    // Rooms only ever grow, so overwriting in place never leaves a tail; truncate anyway.
    if (fwrite($fh, $after) !== strlen($after) || !ftruncate($fh, strlen($after)) || !fflush($fh)) {
        fail('storage', 'The server cannot store games right now.', 500);
    }
}
flock($fh, LOCK_UN);
reply(snapshot($room, $color));
