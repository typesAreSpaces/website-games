<?php
/* Invites for chess. A move is {from, to, promotion}, squares being 0-63; see ../invite/server.php. */
declare(strict_types=1);
require __DIR__ . '/../invite/server.php';

serve_invites(
    game: 'kinghunt',
    cleanMove: function (array $move, int $player): ?array {
        $from = $move['from'] ?? null;
        $to = $move['to'] ?? null;
        $promotion = $move['promotion'] ?? null;
        $pieces = $player === 1 ? ['Q', 'R', 'B', 'N'] : ['q', 'r', 'b', 'n'];
        if (!is_int($from) || !is_int($to) || $from < 0 || $from > 63 || $to < 0 || $to > 63 ||
            $from === $to || ($promotion !== null && !in_array($promotion, $pieces, true))) return null;
        return ['from' => $from, 'to' => $to, 'promotion' => $promotion];
    },
);
