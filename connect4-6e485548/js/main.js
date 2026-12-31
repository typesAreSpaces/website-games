/* Page controller: connects the engine, the board view, the computer and online play. */
import { createGame, playMove, undoMove, canPlay, getLegalMoves, getGameResult,
         dropRow, opponentOf } from './engine.js';
import { chooseMove } from './ai.js';
import { createBoardView } from './board.js';
import { createInvite, illegalMove } from '../../invite/invite.js';

const $ = id => document.getElementById(id);
const COMPUTER_DELAY_MS = 400;

let game = createGame();
let resignedBy = null;    // player who resigned; not part of the engine's rules
let viewPly = 0;          // moves shown; less than game.moves.length while browsing
let hint = null;          // suggested column
let settings = {};        // mode and side of the game being shown
let computerTimer = null; // set while the computer is "thinking"

const board = createBoardView($('board'), onColumn);
const online = createInvite({
  game: 'connect4',
  card: $('inviteCard'),
  description: 'You are Player 1 and drop first; whoever opens the link joins as Player 2.',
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

/* May the person at this screen move right now? */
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
  hint = null;
}

function resetGame() {
  clearTimeout(computerTimer);
  computerTimer = null;
  $('endDialog').close();
  resignedBy = null;
  setGame(createGame());
}

/* Start over with the current settings, leaving any online game. */
function newGame() {
  online.leave();
  resetGame();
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

function play(move) {
  setGame(playMove(game, move.column));
  continueGame();
}

function onColumn(column) {
  if (!canInteract() || !canPlay(game, column)) return;
  if (mode() !== 'invite') { play({ column }); return; }
  // Online moves appear on the board once the server has accepted them.
  online.sendMove(game.moves.length, { column });
  hint = null;
  render();
}

/* Bring the board up to date with the server. Returns whether the game is over. */
function applySnapshot(snapshot, first) {
  if (first) resetGame();
  const wasOver = isOver();
  let next = game;
  // A late, older reply has nothing new, so this does nothing.
  for (const { column } of snapshot.moves.slice(game.moves.length)) {
    if (next.result.over) break;
    if (!canPlay(next, column)) throw illegalMove();
    next = playMove(next, column);
  }
  if (next !== game) setGame(next);
  if (!game.result.over) resignedBy = snapshot.resignedBy;
  if (isOver() && !wasOver) { hint = null; showEnd(); }
  render();
  return isOver();
}

/* ---- Drawing ---- */

function resultText() {
  if (resignedBy !== null) return `Player ${resignedBy} resigned. Player ${opponentOf(resignedBy)} wins!`;
  const { winner, reason } = game.result;
  if (reason === 'connect-four') return `Player ${winner} connected four!`;
  return 'The board is full.';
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
  if (hint !== null) return `Hint: drop a disc in column ${hint + 1}`;
  return turn;
}

function renderMoves() {
  const list = document.createElement('ol');
  game.moves.forEach(({ column }, i) => {
    if (i % 2 === 0) list.append(document.createElement('li'));
    const span = document.createElement('span');
    span.textContent = String(column + 1);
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
  const last = game.moves[viewPly - 1];
  const lastIndex = last ? dropRow(game.positions[viewPly - 1].board, last.column) * 7 + last.column : null;
  const shownResult = getGameResult(shown);
  board.update({
    state: shown,
    movable: interactive ? getLegalMoves(game.state) : [],
    hint: interactive ? hint : null,
    lastIndex,
    winLine: shownResult.over ? shownResult.line : null,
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
  $('difficulty').disabled = $('side').disabled = mode() !== 'computer';
  $('inviteCard').hidden = !invite;
  settings = { mode: mode(), side: $('side').value };
}

/* ---- Controls ---- */

const inProgress = () => !isOver() && (game.moves.length > 0 || Boolean(online.session?.joined));
const confirmLeaving = () => !inProgress() || confirm('A game is in progress. Abandon it and start a new one?');

/* Opponent and side changes restart the game; Cancel restores the setting. */
for (const id of ['mode', 'side']) {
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
  hint = null;
  render();
}
$('backBtn').addEventListener('click', () => browse(-1));
$('forwardBtn').addEventListener('click', () => browse(1));
$('hintBtn').addEventListener('click', () => {
  const move = chooseMove(game, 'hard');
  if (move) hint = move.column;
  render();
});
$('resignBtn').addEventListener('click', () => {
  if (mode() === 'invite') { online.resign(); return; }
  clearTimeout(computerTimer);
  computerTimer = null;
  // Against the computer the human resigns; on a shared screen, the side to move.
  resignedBy = mode() === 'computer' ? localSide() : game.state.currentPlayer;
  hint = null;
  render();
  showEnd();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && hint !== null) { hint = null; render(); }
});

/* ---- Start ---- */

if (online.openedFromLink) {
  $('mode').value = 'invite';
  online.joinFromUrl();
} else {
  newGame(); // also picks up settings the browser restored on reload
}
