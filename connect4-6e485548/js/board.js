/*
 * SVG view of a position. Knows coordinates and drawing, but no rules: the
 * caller says which columns are playable and which cells to highlight.
 */
import { COLS, ROWS } from './engine.js';

const SVG = 'http://www.w3.org/2000/svg';
const MARGIN = 36, CELL = 72, RADIUS = 30;
const WIDTH = MARGIN * 2 + CELL * COLS, HEIGHT = MARGIN * 2 + CELL * ROWS;
const centre = (row, col) => [MARGIN + CELL * (col + 0.5), MARGIN + CELL * (row + 0.5)];

function element(name, attributes = {}, ...children) {
  const el = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
  el.append(...children);
  return el;
}

export function createBoardView(svg, onColumn) {
  const cellEls = [];   // [col][row] -> <circle>
  const columnEls = []; // col -> <g>

  function build() {
    svg.setAttribute('viewBox', `0 0 ${WIDTH} ${HEIGHT}`);
    const grid = element('rect', {
      class: 'grid', x: 8, y: 8, width: WIDTH - 16, height: HEIGHT - 16, rx: 14,
    });
    const children = [grid];
    for (let col = 0; col < COLS; col++) {
      const g = element('g', { role: 'button', tabindex: 0 });
      g.append(element('rect', {
        class: 'hit', x: MARGIN + CELL * col, y: 8, width: CELL, height: HEIGHT - 16,
      }));
      const cells = [];
      for (let row = 0; row < ROWS; row++) {
        const [x, y] = centre(row, col);
        const cell = element('circle', { class: 'cell', cx: x, cy: y, r: RADIUS });
        cells.push(cell);
        g.append(cell);
      }
      const [lx] = centre(0, col);
      g.append(element('text', { class: 'label', x: lx, y: MARGIN + CELL * ROWS + 22 }, String(col + 1)));
      g.addEventListener('click', () => onColumn(col));
      g.addEventListener('keydown', event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onColumn(col);
      });
      cellEls.push(cells);
      columnEls.push(g);
      children.push(g);
    }
    svg.replaceChildren(...children);
  }

  build();

  return {
    update({ state, movable, hint = null, lastIndex = null, winLine = null }) {
      for (let col = 0; col < COLS; col++) for (let row = 0; row < ROWS; row++) {
        const idx = row * COLS + col;
        const player = state.board[idx];
        const classes = ['cell'];
        if (player) classes.push('disc', `p${player}`);
        if (winLine?.includes(idx)) classes.push('win');
        if (idx === lastIndex) classes.push('last');
        cellEls[col][row].setAttribute('class', classes.join(' '));
      }
      for (let col = 0; col < COLS; col++) {
        const classes = ['column'];
        if (movable.includes(col)) classes.push('movable');
        if (col === hint) classes.push('hint');
        columnEls[col].setAttribute('class', classes.join(' '));
        columnEls[col].setAttribute('aria-label',
          `Column ${col + 1}${movable.includes(col) ? ', playable' : ', full'}`);
      }
    },
  };
}
