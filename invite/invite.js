/*
 * Invite games: two players on different computers, for any turn-based game.
 *
 * createInvite() fills the "Invite a friend" card and talks to the game's
 * api.php (see server.php): one request per action, plus a short poll for the
 * opponent's moves. It knows nothing about the game. README.md shows how to
 * add it to a new one.
 */
const POLL_MS = 1500, POLL_HIDDEN_MS = 5000, REQUEST_TIMEOUT_MS = 10000;
const FATAL = ['room_not_found', 'bad_token', 'illegal'];
const IDLE_TEXT = 'Create an invite, then share the link.';

const errorWithCode = (message, code) => Object.assign(new Error(message), { code });

/* Throw this from onSnapshot when a received move breaks the rules. */
export const illegalMove = () => errorWithCode('The game was stopped: an illegal move was received.', 'illegal');

async function request(url, body) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
  let data;
  try {
    const response = await fetch(url, {
      method: 'POST', cache: 'no-store', signal: abort.signal,
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    data = await response.json();
  } catch {
    throw errorWithCode('Could not reach the game server. Check your connection and try again.', 'network');
  } finally { clearTimeout(timer); }
  if (!data.ok) throw errorWithCode(data.message, data.code);
  return data;
}

/* The card's contents. It uses the page's own .row, .muted, .primary and .invite-status styles. */
function buildCard(card, description) {
  card.innerHTML = `
    <h2>Invite a friend</h2>
    <p class="muted"></p>
    <div class="row">
      <button type="button" class="primary" id="createInviteBtn">Create invite</button>
      <button type="button" id="copyInviteBtn">Copy share link</button>
    </div>
    <input id="shareLink" type="text" readonly aria-label="Share link" placeholder="No invite yet">
    <div class="invite-status" id="inviteStatus" aria-live="polite"></div>`;
  card.querySelector('p').textContent = `${description} An invite expires after 24 hours without a move.`;
  const part = id => card.querySelector('#' + id);
  return { create: part('createInviteBtn'), copy: part('copyInviteBtn'), link: part('shareLink'), status: part('inviteStatus') };
}

/*
 * Options:
 *   game         Unique name; prefixes what is saved in the browser.
 *   card         Element to fill with the invite card.
 *   description  Text for the card: who plays which side.
 *   getSetup     () => what the host chose, such as a map. Optional.
 *   onSnapshot   (snapshot, first) => whether the game is over. Bring the board
 *                up to date with
 *                  { player, setup, moves, resignedBy, opponentJoined }
 *                where `moves` is every move so far. `first` is true when a
 *                game has just been created, joined or resumed: reset the
 *                board. Runs on every poll, usually with nothing new.
 *   onChange     () => redraw: `session` changed. Never called before
 *                createInvite has returned.
 */
export function createInvite({ game, card, description, getSetup = () => null, onSnapshot, onChange, url = 'api.php' }) {
  const ui = buildCard(card, description);
  let session = null; // replies for a session that is no longer current are ignored
  let timer = null;

  function setStatus(text, isError = false) {
    if (ui.status.textContent !== text) ui.status.textContent = text;
    ui.status.classList.toggle('error', isError);
  }
  function refreshCard() {
    ui.create.disabled = session !== null;
    ui.copy.disabled = !session?.joined;
    ui.link.value = session?.joined ? `${location.origin}${location.pathname}?invite=${session.room}` : '';
  }
  function changed() { refreshCard(); onChange(); }

  /*
   * The secret token proves which player this is. It is kept in localStorage,
   * so reopening the invite link in the same browser returns the player to
   * their seat.
   */
  const storageKey = room => `${game}-invite:${room}`;
  function savedToken(room) {
    try { return localStorage.getItem(storageKey(room)); } catch { return null; }
  }
  function saveToken(room, token) {
    try { localStorage.setItem(storageKey(room), token); return true; } catch { return false; }
  }
  function setUrl(query) {
    try { window.history.replaceState(null, '', location.pathname + query); } catch {}
  }

  function leave() {
    clearTimeout(timer);
    if (session?.room) {
      try { localStorage.removeItem(storageKey(session.room)); } catch {}
      setUrl('');
    }
    session = null;
    setStatus(IDLE_TEXT);
    refreshCard();
  }

  function receive(snapshot, first = false) {
    const joinedNow = snapshot.opponentJoined && !session.opponentJoined;
    session.opponentJoined ||= snapshot.opponentJoined;
    session.over = onSnapshot(snapshot, first);
    if (session.over) setStatus('Game over.');
    else if (session.opponentJoined) setStatus('Opponent joined — good luck!');
    else setStatus('Share the link above; waiting for your opponent…');
    if (joinedNow) changed();
  }

  function abandon(error) {
    leave();
    setStatus(error.message, true);
    changed();
  }

  function schedule() {
    clearTimeout(timer);
    if (session?.joined && !session.over) timer = setTimeout(poll, document.hidden ? POLL_HIDDEN_MS : POLL_MS);
  }

  /* Ask the server something on behalf of the current session. */
  async function exchange(body, onError) {
    const mine = session;
    try {
      const snapshot = await request(url, { ...body, room: mine.room, token: mine.token });
      if (session === mine) receive(snapshot);
    } catch (error) {
      if (session !== mine) return;
      if (FATAL.includes(error.code)) abandon(error);
      else onError(error);
    }
  }

  async function poll() {
    if (!session?.joined || session.over) return;
    clearTimeout(timer);
    await exchange({ action: 'state' }, () => setStatus('Connection problem — retrying…', true));
    schedule();
  }

  async function start(body) {
    leave();
    const mine = session = { room: null, token: null, player: null, joined: false,
                             opponentJoined: false, sending: false, over: false };
    setStatus(body.action === 'create' ? 'Creating invite…' : 'Joining invite…');
    changed();
    try {
      const snapshot = await request(url, body);
      if (session !== mine) return;
      const { room, token, player } = snapshot;
      Object.assign(mine, { room, token, player, joined: true });
      // Keep the token out of the address bar, where it could be shared by
      // mistake, unless this browser refuses to store it.
      setUrl(saveToken(room, token) ? `?invite=${room}` : `?invite=${room}&k=${token}`);
      receive(snapshot, true);
      changed();
      schedule();
    } catch (error) {
      if (session === mine) abandon(error);
    }
  }

  async function send(body) {
    if (!session?.joined || session.sending || session.over) return;
    const mine = session;
    mine.sending = true;
    await exchange(body, error => setStatus(error.message, true)); // the next poll resyncs
    mine.sending = false;
    if (session !== mine) return;
    onChange();
    schedule();
  }

  ui.create.addEventListener('click', () => {
    if (!session) start({ action: 'create', setup: getSetup() });
  });
  ui.copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(ui.link.value); }
    catch { ui.link.select(); document.execCommand('copy'); }
    ui.copy.textContent = 'Copied!';
    setTimeout(() => { ui.copy.textContent = 'Copy share link'; }, 1200);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  leave();

  const params = new URLSearchParams(location.search);
  return {
    /* null when not in an invite game, otherwise read-only
       { player (1 or 2), joined, opponentJoined, sending, over }. */
    get session() { return session; },
    /* May this player move, if it is `player`'s turn? */
    canMove: player => Boolean(session?.opponentJoined && !session.sending && !session.over && session.player === player),
    /* Was the page opened from an invite link? If so, call joinFromUrl(). */
    openedFromLink: params.has('invite'),
    joinFromUrl() {
      const room = params.get('invite');
      start({ action: 'join', room, token: params.get('k') || savedToken(room) || undefined });
    },
    /* Send a move; it comes back through onSnapshot once the server accepts it.
       `ply` is the number of moves already on the board. */
    sendMove(ply, move) { send({ action: 'move', ply, move }); },
    resign() { send({ action: 'resign' }); },
    leave,
  };
}
