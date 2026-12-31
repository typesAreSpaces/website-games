/*
 * Board graphs. Pure data: no coordinates (see board.js) and no rules (see
 * rules.js). To add a board, call defineMap() here and give it a layout in
 * board.js.
 *
 * A map is { id, name, vertices, edges, adjacency, homes, starts }, where
 * `homes` and `starts` are indexed by player number (1 or 2).
 */

function defineMap({ id, name, edges, homes, starts }) {
  const adjacency = {};
  const link = (a, b) => (adjacency[a] ??= []).push(b);
  for (const [a, b] of edges) { link(a, b); link(b, a); } // undirected
  for (const list of Object.values(adjacency)) Object.freeze(list.sort());
  return Object.freeze({
    id, name, edges, homes, starts,
    vertices: Object.freeze(Object.keys(adjacency).sort()),
    adjacency: Object.freeze(adjacency),
  });
}

const RECTANGLES = [
  ['A', 'B'], ['B', 'C'], ['C', 'F'], ['F', 'E'], ['E', 'D'], ['D', 'A'],
  ['G', 'H'], ['H', 'I'], ['I', 'L'], ['L', 'K'], ['K', 'J'], ['J', 'G'],
];
const homes = { 1: 'B', 2: 'K' };
const starts = { 1: ['A', 'B', 'C'], 2: ['J', 'K', 'L'] };

const GRID_ROWS = [['A', 'B', 'C'], ['D', 'E', 'F'], ['G', 'H', 'I'], ['J', 'K', 'L'], ['M', 'N', 'O']];
const GRID_EDGES = [];
for (const row of GRID_ROWS) for (let i = 0; i < row.length - 1; i++) GRID_EDGES.push([row[i], row[i + 1]]);
for (let r = 0; r < GRID_ROWS.length - 1; r++) for (let c = 0; c < 3; c++) GRID_EDGES.push([GRID_ROWS[r][c], GRID_ROWS[r + 1][c]]);

export const MAPS = Object.freeze({
  'with-center': defineMap({
    id: 'with-center', name: 'A – central vertex',
    edges: [...RECTANGLES, ['E', 'M'], ['M', 'H']], homes, starts,
  }),
  'without-center': defineMap({
    id: 'without-center', name: 'B – no central vertex',
    edges: [...RECTANGLES, ['E', 'H']], homes, starts,
  }),
  'double-bridge': defineMap({
    id: 'double-bridge', name: 'Two bridges between the rings',
    edges: [...RECTANGLES, ['E', 'H'], ['F', 'I']], homes, starts,
  }),
  'wide': defineMap({
    id: 'wide', name: 'Diagonal shortcuts inside each ring',
    edges: [...RECTANGLES, ['E', 'H'], ['A', 'E'], ['C', 'E'], ['J', 'H'], ['L', 'H']],
    homes, starts,
  }),
  'hub': defineMap({
    id: 'hub', name: 'Central vertex M connected to all four sides',
    edges: [...RECTANGLES, ['E', 'M'], ['M', 'H'], ['M', 'D'], ['M', 'F'], ['M', 'G'], ['M', 'I']],
    homes, starts,
  }),
  'grid-5x3': defineMap({
    id: 'grid-5x3', name: 'Plain 5×3 grid, no bottleneck',
    edges: GRID_EDGES, homes: { 1: 'B', 2: 'N' }, starts: { 1: ['A', 'B', 'C'], 2: ['M', 'N', 'O'] },
  }),
  'tilted': defineMap({
    id: 'tilted', name: 'Asymmetric: P1 gets an extra D–H shortcut',
    edges: [...RECTANGLES, ['E', 'H'], ['D', 'H']], homes, starts,
  }),
});

export function getMap(mapId) {
  if (!Object.hasOwn(MAPS, mapId)) throw new RangeError(`Unknown map: ${mapId}`);
  return MAPS[mapId];
}
