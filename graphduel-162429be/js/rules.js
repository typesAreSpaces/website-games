/*
 * Rule configuration. The engine asks this object every question whose answer
 * depends on the rules, so a variant is a copy with some fields replaced:
 *
 *   const FIVEFOLD = { ...STANDARD_RULES, id: 'fivefold', repetitionLimit: 5 };
 *
 * and is passed as the last argument of the engine functions. All functions
 * here must be pure and deterministic.
 */

export const STANDARD_RULES = Object.freeze({
  id: 'standard',

  /* A position seen this many times is a draw. */
  repetitionLimit: 3,

  /* Vertices the piece on `from` may move to: adjacent and unoccupied. */
  destinations(map, state, from) {
    return map.adjacency[from].filter(
      v => !state.player1.includes(v) && !state.player2.includes(v));
  },

  /* Occupied vertices after the move. A capture rule would edit both lists. */
  movePieces(map, state, from, to) {
    const own = state.currentPlayer === 1 ? 'player1' : 'player2';
    return {
      player1: state.player1, player2: state.player2,
      [own]: state[own].map(v => (v === from ? to : v)),
    };
  },

  /* The player who has reached the opponent's home vertex, or null. */
  winner(map, state) {
    if (state.player1.includes(map.homes[2])) return 1;
    if (state.player2.includes(map.homes[1])) return 2;
    return null;
  },
});
