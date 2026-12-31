/*
 * Invite games over api.php: one request per action, plus a short poll for the
 * opponent's moves. Knows nothing about the board; it passes snapshots
 *   { room, token, map, player, moves, resignedBy, opponentJoined }
 * to `onSnapshot`, which returns true once the game is over and may throw an
 * error with code "illegal" to abandon the game.
 */
const POLL_MS = 1500, POLL_HIDDEN_MS = 5000, REQUEST_TIMEOUT_MS = 10000;
const FATAL = ['room_not_found', 'bad_token', 'illegal'];

async function request(body) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
  let data;
  try {
    const response = await fetch('api.php', {
      method: 'POST', cache: 'no-store', signal: abort.signal,
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    data = await response.json();
  } catch {
    throw Object.assign(new Error('Could not reach the game server. Check your connection and try again.'), { code: 'network' });
  } finally { clearTimeout(timer); }
  if (!data.ok) throw Object.assign(new Error(data.message), { code: data.code });
  return data;
}

/*
 * The secret token that proves which player this is. It is kept in
 * localStorage, so reopening the invite link in the same browser returns the
 * player to their seat.
 */
const storageKey = room => 'graphduel-invite:' + room;
function savedToken(room) {
  try { return localStorage.getItem(storageKey(room)); } catch { return null; }
}
function saveToken(room, token) {
  try { localStorage.setItem(storageKey(room), token); return true; } catch { return false; }
}

/* onStatus(text, isError); onChange() after the connection state changes. */
export function createOnline({ onSnapshot, onStatus, onChange }) {
  let session = null; // replies for a session that is no longer current are ignored
  let timer = null;

  function setUrl(query) {
    try { history.replaceState(null, '', location.pathname + query); } catch {}
  }

  function leave() {
    clearTimeout(timer);
    if (session?.room) {
      try { localStorage.removeItem(storageKey(session.room)); } catch {}
      setUrl('');
    }
    session = null;
  }

  function receive(snapshot) {
    session.opponentJoined ||= snapshot.opponentJoined;
    session.over = onSnapshot(snapshot);
    if (session.over) onStatus('Game over.');
    else if (session.opponentJoined) onStatus('Opponent joined — good luck!');
    else onStatus('Share the link above; waiting for your opponent…');
  }

  function abandon(error) {
    leave();
    onStatus(error.message, true);
    onChange();
  }

  function schedule() {
    clearTimeout(timer);
    if (session?.joined && !session.over) timer = setTimeout(poll, document.hidden ? POLL_HIDDEN_MS : POLL_MS);
  }

  /* Ask the server something on behalf of the current session. */
  async function exchange(body, onError) {
    const mine = session;
    try {
      const snapshot = await request({ ...body, room: mine.room, token: mine.token });
      if (session !== mine) return;
      receive(snapshot);
    } catch (error) {
      if (session !== mine) return;
      if (FATAL.includes(error.code)) { abandon(error); return; }
      onError(error);
    }
  }

  async function poll() {
    if (!session?.joined || session.over) return;
    clearTimeout(timer);
    await exchange({ action: 'state' }, () => onStatus('Connection problem — retrying…', true));
    schedule();
  }

  async function start(body) {
    leave();
    const mine = session = { room: null, token: null, player: null, joined: false,
                             opponentJoined: false, sending: false, over: false };
    onStatus(body.action === 'create' ? 'Creating invite…' : 'Joining invite…');
    onChange();
    try {
      const snapshot = await request(body);
      if (session !== mine) return;
      const { room, token, player } = snapshot;
      Object.assign(mine, { room, token, player, joined: true });
      // Keep the token out of the address bar, where it could be shared by
      // mistake, unless this browser refuses to store it.
      setUrl(saveToken(room, token) ? `?invite=${room}` : `?invite=${room}&k=${token}`);
      receive(snapshot);
      onChange();
      schedule();
    } catch (error) {
      if (session === mine) abandon(error);
    }
  }

  async function send(body) {
    if (!session?.joined || session.sending) return;
    const mine = session;
    mine.sending = true;
    await exchange(body, error => onStatus(error.message, true)); // the next poll resyncs
    mine.sending = false;
    schedule();
  }

  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });

  return {
    get session() { return session; },
    get shareUrl() {
      return session?.room ? `${location.origin}${location.pathname}?invite=${session.room}` : '';
    },
    create: map => start({ action: 'create', map }),
    join: (room, token) => start({ action: 'join', room, token: token || savedToken(room) || undefined }),
    sendMove: (ply, move) => send({ action: 'move', ply, ...move }),
    resign: () => send({ action: 'resign' }),
    leave,
  };
}
