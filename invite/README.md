# Invite games

Lets two people play any turn-based game online by sharing a link.

| File | Role |
|---|---|
| `invite.js` | Browser side: the "Invite a friend" card, the connection, returning to your seat |
| `server.php` | Server side: rooms, who may move and when, expiry |
| `index.html` | Blank page, so the server does not list this folder |

It assumes two players who strictly alternate, with player 1 (the host) moving
first. The server checks turns and the shape of a move. Each browser checks the
rules and stops the game if it receives an illegal move.

## Adding it to a game

Put the game in its own folder next to this one. This is a complete game: ten
stones, take one to three per turn, and whoever takes the last one wins.

`api.php` names the game and cleans incoming moves, which are untrusted:

```php
<?php
declare(strict_types=1);
require __DIR__ . '/../invite/server.php';

serve_invites(
    game: 'nim', // unique among the games
    cleanMove: fn(array $move, int $player): ?array =>
        in_array($move['take'] ?? null, [1, 2, 3], true) ? ['take' => $move['take']] : null,
);
```

`index.html` rebuilds its position from the list of moves:

```html
<!doctype html>
<meta charset="utf-8">
<meta name="robots" content="noindex, nofollow">
<title>Nim</title>
<p id="status"></p>
<button>1</button> <button>2</button> <button>3</button>
<div id="inviteCard"></div>
<script type="module">
import { createInvite, illegalMove } from '../invite/invite.js';
let moves = [];
const left = () => moves.reduce((stones, m) => stones - m.take, 10);
const turn = () => moves.length % 2 + 1;

const online = createInvite({
  game: 'nim',
  card: document.getElementById('inviteCard'),
  description: 'You move first.',
  onSnapshot(snapshot, first) {
    if (first) moves = [];
    for (const move of snapshot.moves.slice(moves.length)) {
      if (move.take > left()) throw illegalMove();
      moves.push(move);
    }
    render();
    return left() === 0 || snapshot.resignedBy !== null; // is the game over?
  },
  onChange: () => render(),
});

function render() {
  document.getElementById('status').textContent = left() === 0
    ? `Player ${3 - turn()} wins` : `${left()} stones left, player ${turn()} to move`;
  for (const button of document.querySelectorAll('body > button')) {
    button.disabled = !online.canMove(turn()) || Number(button.textContent) > left();
    button.onclick = () => online.sendMove(moves.length, { take: Number(button.textContent) });
  }
}
render();
if (online.openedFromLink) online.joinFromUrl();
</script>
```

- **Choices before the game** (a map, say): return them from `getSetup` in the
  page, check them with `validSetup` in `api.php`, and read `snapshot.setup`.
- **Resigning and leaving:** call `online.resign()`, and `online.leave()` when
  the player starts something else.
- **Styling:** the card uses the page's own `.row`, `.muted`, `.primary` and
  `.invite-status` (plus `.error`) styles, and `#shareLink`.

Graph Duel (`js/main.js`) uses all of these.

## Testing

`node --test invite/tests/` from the repository root. It needs PHP.
To try an invite by hand, open the link in a private window: in the same
browser you return to your own seat.
