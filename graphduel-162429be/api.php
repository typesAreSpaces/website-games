<?php
/* Invites for Graph Duel. The setup is a map id and a move is {from, to}; see ../invite/server.php. */
declare(strict_types=1);
require __DIR__ . '/../invite/server.php';

const MAPS = ['with-center' => 'ABCDEFGHIJKLM', 'without-center' => 'ABCDEFGHIJKL']; // vertices

serve_invites(
    game: 'graphduel',
    validSetup: fn(mixed $map): bool => is_string($map) && isset(MAPS[$map]),
    cleanMove: function (array $move, int $player, string $map): ?array {
        $isVertex = fn($v) => is_string($v) && strlen($v) === 1 && str_contains(MAPS[$map], $v);
        $from = $move['from'] ?? null;
        $to = $move['to'] ?? null;
        if (!$isVertex($from) || !$isVertex($to) || $from === $to) return null;
        return ['from' => $from, 'to' => $to];
    },
);
