/* Page controller: connects the engine, the board view, the computer and online play. */
import { MAPS, getMap } from './maps.js';
import { createGame, playMove, undoMove, canPlay, getLegalMoves, getLegalMovesForPiece,
         opponentOf, ownerOf } from './engine.js';
import { RULES, getRules } from './rules.js';
import { chooseMove } from './ai.js';
import { createBoardView } from './board.js';
import { createInvite, illegalMove } from '../../invite/invite.js';

const $ = id => document.getElementById(id);
const COMPUTER_DELAY_MS = 400;

for (const map of Object.values(MAPS)) $('map').add(new Option(map.name, map.id));

let game = createGame($('map').value, getRules($('rules').value));
let resignedBy = null;    // player who resigned; not part of the engine's rules
let viewPly = 0;          // moves shown; less than game.moves.length while browsing
let selected = null;      // selected vertex
let hint = null;          // suggested move
let flipped = false;
let settings = {};        // map, mode and side of the game being shown
let computerTimer = null; // set while the computer is "thinking"

const board = createBoardView($('board'), onVertex);
const online = createInvite({
  game: 'graphduel',
  card: $('inviteCard'),
  description: 'Choose a map, then create an invite. You are Player 1; whoever opens the link joins as Player 2.',
  getSetup: () => `${$('map').value}|${$('rules').value}`,
  onSnapshot: applySnapshot,
  onChange: render,
});

/* ---- Who plays what ---- */

const mode = () => $('mode').value;
const localSide = () => Number($('side').value);
const isOver = () => game.result.over || resignedBy !== null;
const isViewing = () => viewPly < game.moves.length;

/* 'human', 'computer' or 'remote'. Other line-ups only need a change here. */
function controllerOf(player) {
  if (mode() === 'computer') return player === localSide() ? 'human' : 'computer';
  if (mode() === 'invite') return player === online.session?.player ? 'human' : 'remote';
  return 'human';
}

/* May the person at this screen move a piece right now? */
function canInteract() {
  if (isOver() || isViewing() || controllerOf(game.state.currentPlayer) !== 'human') return false;
  return mode() !== 'invite' || online.canMove(game.state.currentPlayer);
}

/* Moves to take back so that a human is to move again; 0 if impossible. */
function undoSteps() {
  if (mode() === 'invite') return 0;
  for (let steps = 1; steps <= game.moves.length; steps++) {
    const { currentPlayer } = game.positions[game.moves.length - steps];
    if (controllerOf(currentPlayer) === 'human') return steps;
  }
  return 0;
}

/* ---- Playing ---- */

function setGame(next) {
  game = next;
  viewPly = game.moves.length;
  selected = hint = null;
}

/* Invite setups are "mapId|rulesId"; older invites carry only the map. */
function parseSetup(setup) {
  const [mapId, rulesId = 'standard'] = String(setup).split('|');
  return { mapId, rulesId: RULES[rulesId] ? rulesId : 'standard' };
}

function resetGame(mapId = $('map').value, rulesId = $('rules').value) {
  clearTimeout(computerTimer);
  computerTimer = null;
  $('endDialog').close();
  resignedBy = null;
  setGame(createGame(mapId, getRules(rulesId)));
}

/* Start over with the current settings, leaving any online game. */
function newGame() {
  online.leave();
  resetGame();
  flipped = mode() === 'computer' && localSide() === 2;
  continueGame();
}

/* Draw the position, then announce the end or let the computer move. */
function continueGame() {
  if (!isOver() && controllerOf(game.state.currentPlayer) === 'computer') {
    computerTimer = setTimeout(() => {
      computerTimer = null;
      play(chooseMove(game, $('difficulty').value));
    }, COMPUTER_DELAY_MS);
  }
  render();
  if (isOver()) showEnd();
}

function play({ from, to }) {
  setGame(playMove(game, from, to));
  continueGame();
}

function onVertex(vertex) {
  if (!canInteract()) return;
  if (selected !== null && canPlay(game, selected, vertex)) {
    const move = { from: selected, to: vertex };
    if (mode() !== 'invite') { play(move); return; }
    // Online moves appear on the board once the server has accepted them.
    online.sendMove(game.moves.length, move);
    selected = null;
  } else {
    const own = ownerOf(game.state, vertex) === game.state.currentPlayer;
    selected = own && vertex !== selected ? vertex : null;
  }
  hint = null;
  render();
}

/* Bring the board up to date with the server. Returns whether the game is over. */
function applySnapshot(snapshot, first) {
  if (first) {
    const { mapId, rulesId } = parseSetup(snapshot.setup);
    $('map').value = mapId;
    $('rules').value = rulesId;
    resetGame(mapId, rulesId);
    flipped = snapshot.player === 2;
  }
  const wasOver = isOver();
  let next = game;
  // A late, older reply has nothing new, so this does nothing.
  for (const { from, to } of snapshot.moves.slice(game.moves.length)) {
    if (next.result.over) break;
    if (!canPlay(next, from, to)) throw illegalMove();
    next = playMove(next, from, to);
  }
  if (next !== game) setGame(next);
  if (!game.result.over) resignedBy = snapshot.resignedBy;
  if (isOver() && !wasOver) { selected = hint = null; showEnd(); }
  render();
  return isOver();
}

/* ---- Drawing ---- */

function resultText() {
  if (resignedBy !== null) return `Player ${resignedBy} resigned. Player ${opponentOf(resignedBy)} wins!`;
  const { winner, reason } = game.result;
  if (reason === 'home-reached') return `Player ${winner} reached ${getMap(game.state.mapId).homes[opponentOf(winner)]} and wins!`;
  if (reason === 'elimination') return `Player ${winner} captured every piece of Player ${opponentOf(winner)} and wins!`;
  if (reason === 'no-legal-moves') return `Player ${game.state.currentPlayer} has no legal move.`;
  return `The same position occurred ${game.rules.repetitionLimit} times.`;
}

function showEnd() {
  const winner = resignedBy !== null ? opponentOf(resignedBy) : game.result.winner;
  $('endTitle').textContent = winner ? `Player ${winner} wins` : 'Draw';
  $('endText').textContent = resultText();
  if (!$('endDialog').open) $('endDialog').showModal();
}

function statusText(shown) {
  const turn = `Player ${shown.currentPlayer} to move`;
  if (isViewing()) return `Viewing the position after ${viewPly} of ${game.moves.length} moves — ${turn}. Use Forward to return to the game.`;
  if (isOver()) return `Game over — ${resultText()}`;
  if (mode() === 'invite') {
    if (!online.session?.joined) return 'Create an invite to start an online game.';
    if (!online.session.opponentJoined) return `You are Player ${online.session.player}. Waiting for your opponent to join…`;
    return `${turn} — ${canInteract() ? 'your move' : "opponent's move"}`;
  }
  if (computerTimer !== null) return `${turn} — the computer is thinking…`;
  if (hint) return `Hint: move ${hint.from} to ${hint.to}`;
  if (selected && !getLegalMovesForPiece(game.state, selected, game.rules).length) return `${turn} — the piece on ${selected} is blocked`;
  return turn;
}

function renderMoves() {
  const list = document.createElement('ol');
  game.moves.forEach(({ from, to }, i) => {
    if (i % 2 === 0) list.append(document.createElement('li'));
    const span = document.createElement('span');
    span.textContent = `${from}–${to}`;
    span.className = i === viewPly - 1 ? 'cur' : i >= viewPly ? 'future' : '';
    list.lastChild.append(span);
  });
  $('moves').replaceChildren(game.moves.length ? list : 'No moves yet.');
  const current = list.querySelector('.cur');
  $('moves').scrollTop = current ? current.offsetTop - $('moves').offsetTop - 80 : 0;
}

function render() {
  const shown = game.positions[viewPly];
  const interactive = canInteract();
  board.update({
    map: getMap(shown.mapId), state: shown, flipped, selected,
    targets: selected ? getLegalMovesForPiece(game.state, selected, game.rules) : [],
    movable: interactive ? getLegalMoves(game.state, game.rules).map(m => m.from) : [],
    lastMove: game.moves[viewPly - 1],
  });
  $('status').textContent = statusText(shown);
  $('status').dataset.player = isOver() && !isViewing() ? '' : shown.currentPlayer;
  $('moveCount').textContent = shown.moveCount;
  renderMoves();

  const invite = mode() === 'invite', session = online.session;
  $('undoBtn').disabled = computerTimer !== null || isViewing() || undoSteps() === 0;
  $('backBtn').disabled = viewPly === 0;
  $('forwardBtn').disabled = !isViewing();
  $('hintBtn').disabled = !interactive || invite;
  $('resignBtn').disabled = isOver() || isViewing() || (invite ? !session?.joined : game.moves.length === 0);
  $('map').disabled = $('rules').disabled = invite && session !== null; // fixed once the invite exists
  $('difficulty').disabled = $('side').disabled = mode() !== 'computer';
  $('inviteCard').hidden = !invite;
  settings = { map: $('map').value, mode: mode(), side: $('side').value, rules: $('rules').value };
}

/* ---- Controls ---- */

const inProgress = () => !isOver() && (game.moves.length > 0 || Boolean(online.session?.joined));
const confirmLeaving = () => !inProgress() || confirm('A game is in progress. Abandon it and start a new one?');

/* Map, rules, opponent and side changes restart the game; Cancel restores the setting. */
for (const id of ['map', 'mode', 'side', 'rules']) {
  $(id).addEventListener('change', () => {
    const chosen = $(id).value;
    $(id).value = settings[id]; // judge "in progress" under the old setting
    if (!confirmLeaving()) return;
    $(id).value = chosen;
    newGame();
  });
}

$('restartBtn').addEventListener('click', () => {
  // Offline, Restart does what it says; online it would abandon the opponent.
  if (!online.session || confirmLeaving()) newGame();
});
$('againBtn').addEventListener('click', newGame);
$('undoBtn').addEventListener('click', () => {
  const steps = undoSteps();
  if (!steps || computerTimer !== null || isViewing()) return;
  resignedBy = null;
  setGame(undoMove(game, steps));
  render();
});
function browse(step) {
  viewPly = Math.min(game.moves.length, Math.max(0, viewPly + step));
  selected = hint = null;
  render();
}
$('backBtn').addEventListener('click', () => browse(-1));
$('forwardBtn').addEventListener('click', () => browse(1));
$('flipBtn').addEventListener('click', () => { flipped = !flipped; render(); });
$('hintBtn').addEventListener('click', () => {
  hint = chooseMove(game, 'hard');
  selected = hint.from;
  render();
});
$('resignBtn').addEventListener('click', () => {
  if (mode() === 'invite') { online.resign(); return; }
  clearTimeout(computerTimer);
  computerTimer = null;
  // Against the computer the human resigns; on a shared screen, the side to move.
  resignedBy = mode() === 'computer' ? localSide() : game.state.currentPlayer;
  selected = hint = null;
  render();
  showEnd();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && selected !== null) { selected = hint = null; render(); }
});

/* ---- Start ---- */

if (online.openedFromLink) {
  $('mode').value = 'invite';
  online.joinFromUrl();
} else {
  newGame(); // also picks up settings the browser restored on reload
}
