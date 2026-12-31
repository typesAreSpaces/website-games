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

export const MAPS = Object.freeze({
  'with-center': defineMap({
    id: 'with-center', name: 'A – central vertex',
    edges: [...RECTANGLES, ['E', 'M'], ['M', 'H']], homes, starts,
  }),
  'without-center': defineMap({
    id: 'without-center', name: 'B – no central vertex',
    edges: [...RECTANGLES, ['E', 'H']], homes, starts,
  }),
});

export function getMap(mapId) {
  if (!Object.hasOwn(MAPS, mapId)) throw new RangeError(`Unknown map: ${mapId}`);
  return MAPS[mapId];
}
