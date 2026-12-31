/*
 * SVG view of a position. Knows coordinates and drawing, but no rules: the
 * caller says which vertices are movable, selected or targets.
 */
const SVG = 'http://www.w3.org/2000/svg';
const MARGIN = 55, COLUMN = 150, ROW = 105;

/* [column, row] of every vertex. */
const WITH_CENTER = {
  A: [0, 0], B: [1, 0], C: [2, 0], D: [0, 1], E: [1, 1], F: [2, 1], M: [1, 2],
  G: [0, 3], H: [1, 3], I: [2, 3], J: [0, 4], K: [1, 4], L: [2, 4],
};
const WITHOUT_CENTER = {
  A: [0, 0], B: [1, 0], C: [2, 0], D: [0, 1], E: [1, 1], F: [2, 1],
  G: [0, 2], H: [1, 2], I: [2, 2], J: [0, 3], K: [1, 3], L: [2, 3],
};
const LAYOUTS = {
  'with-center': WITH_CENTER,
  'without-center': WITHOUT_CENTER,
  'double-bridge': WITHOUT_CENTER,
  'wide': WITHOUT_CENTER,
  'hub': WITH_CENTER,
  'grid-5x3': {
    A: [0, 0], B: [1, 0], C: [2, 0], D: [0, 1], E: [1, 1], F: [2, 1],
    G: [0, 2], H: [1, 2], I: [2, 2], J: [0, 3], K: [1, 3], L: [2, 3],
    M: [0, 4], N: [1, 4], O: [2, 4],
  },
  'tilted': WITHOUT_CENTER,
};

function element(name, attributes = {}, ...children) {
  const el = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
  el.append(...children);
  return el;
}

export function createBoardView(svg, onVertex) {
  let drawn = null;           // which map and orientation the DOM shows
  let position = {};          // vertex -> [x, y]
  let vertexEls = {};         // vertex -> <g>
  let pieces = { 1: [], 2: [] }; // [{ el, vertex }], kept so that moves animate

  function build(map, flipped, state) {
    const layout = LAYOUTS[map.id];
    const columns = Math.max(...Object.values(layout).map(p => p[0]));
    const rows = Math.max(...Object.values(layout).map(p => p[1]));
    position = Object.fromEntries(map.vertices.map(v => {
      const [c, r] = layout[v];
      return [v, [MARGIN + COLUMN * (flipped ? columns - c : c), MARGIN + ROW * (flipped ? rows - r : r)]];
    }));
    svg.setAttribute('viewBox', `0 0 ${2 * MARGIN + COLUMN * columns} ${2 * MARGIN + ROW * rows}`);

    const edges = map.edges.map(([a, b]) => element('line', {
      class: 'edge', x1: position[a][0], y1: position[a][1], x2: position[b][0], y2: position[b][1] }));

    vertexEls = {};
    for (const v of map.vertices) {
      const [x, y] = position[v];
      const g = element('g', { transform: `translate(${x} ${y})`, role: 'button', tabindex: 0 },
        element('circle', { class: 'hit', r: 46 }),
        element('circle', { class: 'dot', r: 13 }));
      for (const player of [1, 2]) {
        if (map.homes[player] === v) g.append(element('circle', { class: `home p${player}`, r: 31 }));
      }
      g.append(element('circle', { class: 'mark', r: 26 }), element('text', { class: 'label', x: 34, y: -28 }, v));
      g.addEventListener('click', () => onVertex(v));
      g.addEventListener('keydown', event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onVertex(v);
      });
      vertexEls[v] = g;
    }

    pieces = { 1: [], 2: [] };
    for (const player of [1, 2]) for (const vertex of state[`player${player}`]) {
      const el = element('g', { class: `piece p${player}`, 'aria-hidden': true },
        element('circle', { r: 21 }), element('text', {}, String(player)));
      pieces[player].push({ el, vertex });
    }
    svg.replaceChildren(...edges, ...Object.values(vertexEls), ...pieces[1].map(p => p.el), ...pieces[2].map(p => p.el));
  }

  /* Pieces that are still in place stay; the others slide to the new vertices. */
  function placePieces(player, vertices) {
    // A captured piece has no vertex left: drop its element entirely.
    if (pieces[player].length > vertices.length) {
      pieces[player] = pieces[player].filter(p => {
        if (vertices.includes(p.vertex)) return true;
        p.el.remove();
        return false;
      });
    }
    const free = vertices.filter(v => !pieces[player].some(p => p.vertex === v));
    for (const piece of pieces[player]) {
      if (!vertices.includes(piece.vertex)) piece.vertex = free.shift();
      const [x, y] = position[piece.vertex];
      piece.el.style.transform = `translate(${x}px, ${y}px)`;
    }
  }

  return {
    update({ map, state, flipped, selected, targets, movable, lastMove }) {
      const key = `${map.id}|${flipped}`;
      // Undoing over a capture brings a piece back that has no element.
      if (pieces[1].length < state.player1.length || pieces[2].length < state.player2.length) drawn = null;
      if (drawn !== key) { build(map, flipped, state); drawn = key; }
      placePieces(1, state.player1);
      placePieces(2, state.player2);
      for (const v of map.vertices) {
        const el = vertexEls[v];
        const isTarget = targets.includes(v);
        const classes = ['vertex'];
        if (v === selected) classes.push('selected');
        if (isTarget) classes.push('target');
        if (movable.includes(v)) classes.push('movable');
        if (lastMove && (v === lastMove.from || v === lastMove.to)) classes.push('last');
        el.setAttribute('class', classes.join(' '));

        const owner = state.player1.includes(v) ? 1 : state.player2.includes(v) ? 2 : null;
        const home = map.homes[1] === v ? 1 : map.homes[2] === v ? 2 : null;
        const label = [`Vertex ${v}`];
        if (home) label.push(`Player ${home}'s home`);
        label.push(owner ? `Player ${owner} piece` : 'empty');
        if (v === selected) label.push('selected');
        if (isTarget) label.push('legal destination');
        el.setAttribute('aria-label', label.join(', '));
      }
    },
  };
}
