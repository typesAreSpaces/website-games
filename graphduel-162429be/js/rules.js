/*
 * Rule configuration. The engine asks this object every question whose answer
 * depends on the rules, so a variant is a copy with some fields replaced:
 *
 *   const FIVEFOLD = { ...STANDARD_RULES, id: 'fivefold', repetitionLimit: 5 };
 *
 * and is passed as the last argument of the engine functions. All functions
 * here must be pure and deterministic.
 *
 * The shipped variants are combinations of two independent options:
 *   capture       a piece may move onto an adjacent opponent piece, removing
 *                 it; capturing every opponent piece wins
 *   noBacktrack   a piece may not move to the vertex it came from on its
 *                 previous move (the engine tracks that in `state.prev`)
 */

function makeRules({ id, capture = false, noBacktrack = false }) {
  return Object.freeze({
    id,
    capture,
    noBacktrack,

    /* A position seen this many times is a draw. */
    repetitionLimit: 3,

    /* Vertices the piece on `from` may move to. */
    destinations(map, state, from) {
      const own = state.currentPlayer === 1 ? state.player1 : state.player2;
      const foe = state.currentPlayer === 1 ? state.player2 : state.player1;
      let dests = map.adjacency[from].filter(v => !own.includes(v) && (capture || !foe.includes(v)));
      if (noBacktrack) {
        const prev = state.prev?.[from];
        if (prev !== undefined) dests = dests.filter(v => v !== prev);
      }
      return dests;
    },

    /* Occupied vertices after the move. Capture also removes the foe on `to`. */
    movePieces(map, state, from, to) {
      const own = state.currentPlayer === 1 ? 'player1' : 'player2';
      const foe = state.currentPlayer === 1 ? 'player2' : 'player1';
      return {
        player1: state.player1, player2: state.player2,
        [own]: state[own].map(v => (v === from ? to : v)),
        ...(capture ? { [foe]: state[foe].filter(v => v !== to) } : {}),
      };
    },

    /* The player who has reached the opponent's home vertex, or null. */
    winner(map, state) {
      if (state.player1.includes(map.homes[2])) return 1;
      if (state.player2.includes(map.homes[1])) return 2;
      if (capture && state.player1.length === 0) return 2;
      if (capture && state.player2.length === 0) return 1;
      return null;
    },

    /* How a winner won; reaching home takes precedence over elimination. */
    winReason(map, state) {
      if (state.player1.includes(map.homes[2]) || state.player2.includes(map.homes[1])) {
        return 'home-reached';
      }
      return 'elimination';
    },
  });
}

export const STANDARD_RULES = makeRules({ id: 'standard' });

/*
 * Capture: a piece may also move onto an adjacent opponent piece, removing
 * it. The turn then passes as usual — no extra move. A player also wins by
 * capturing every opponent piece, which breaks the standard defence of
 * sitting on your own home: that piece can be taken. Reaching the
 * opponent's home still wins immediately and takes precedence.
 */
export const CAPTURE_RULES = makeRules({ id: 'capture', capture: true });

/*
 * No-backtrack: a piece may not immediately reverse its last move. Alone it
 * still solves to a draw (pieces get trapped), but with capture it is the
 * only tested combination that is decisive on both original maps.
 */
export const NO_BACKTRACK_RULES = makeRules({ id: 'no-backtrack', noBacktrack: true });

export const CAPTURE_NO_BACKTRACK_RULES = makeRules({
  id: 'capture-no-backtrack', capture: true, noBacktrack: true,
});

export const RULES = Object.freeze({
  standard: STANDARD_RULES,
  capture: CAPTURE_RULES,
  'no-backtrack': NO_BACKTRACK_RULES,
  'capture-no-backtrack': CAPTURE_NO_BACKTRACK_RULES,
});

export function getRules(rulesId) {
  if (!Object.hasOwn(RULES, rulesId)) throw new RangeError(`Unknown rules: ${rulesId}`);
  return RULES[rulesId];
}
