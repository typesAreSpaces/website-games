<?php
/* Invites for Graph Duel. The setup is "mapId" or "mapId|rulesId" (older
 * invites carry only the map) and a move is {from, to}; see ../invite/server.php. */
declare(strict_types=1);
require __DIR__ . '/../invite/server.php';

const MAPS = [ // vertices per map
    'with-center' => 'ABCDEFGHIJKLM',
    'without-center' => 'ABCDEFGHIJKL',
    'double-bridge' => 'ABCDEFGHIJKL',
    'wide' => 'ABCDEFGHIJKL',
    'hub' => 'ABCDEFGHIJKLM',
    'grid-5x3' => 'ABCDEFGHIJKLMNO',
    'tilted' => 'ABCDEFGHIJKL',
];
const RULES = ['standard', 'capture', 'no-backtrack', 'capture-no-backtrack'];

function setup_map(mixed $setup): ?string {
    if (!is_string($setup)) return null;
    $parts = explode('|', $setup);
    if (count($parts) > 2 || !isset(MAPS[$parts[0]])) return null;
    if (count($parts) === 2 && !in_array($parts[1], RULES, true)) return null;
    return $parts[0];
}

serve_invites(
    game: 'graphduel',
    validSetup: fn(mixed $setup): bool => setup_map($setup) !== null,
    cleanMove: function (array $move, int $player, string $setup): ?array {
        $map = setup_map($setup);
        if ($map === null) return null;
        $isVertex = fn($v) => is_string($v) && strlen($v) === 1 && str_contains(MAPS[$map], $v);
        $from = $move['from'] ?? null;
        $to = $move['to'] ?? null;
        if (!$isVertex($from) || !$isVertex($to) || $from === $to) return null;
        return ['from' => $from, 'to' => $to];
    },
);
