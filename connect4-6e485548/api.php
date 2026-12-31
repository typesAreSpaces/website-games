<?php
/* Invites for Connect 4. A move is {column}, 0-6 left to right; see ../invite/server.php. */
declare(strict_types=1);
require __DIR__ . '/../invite/server.php';

serve_invites(
    game: 'connect4',
    cleanMove: fn(array $move, int $player): ?array =>
        is_int($move['column'] ?? null) && $move['column'] >= 0 && $move['column'] < 7
            ? ['column' => $move['column']] : null,
);
