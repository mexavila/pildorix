// Pure grid operations shared by the game session and tests.

import { COLS, ROWS, colorOf, isPill, isVirus } from './constants.js';

export const idx = (x, y) => y * COLS + x;

/**
 * Returns indices of all cells that belong to a horizontal or vertical run of
 * 4+ same-colour pieces (viruses and pill halves both count).
 */
export function findMatches(grid) {
  const hits = new Set();

  for (let y = 0; y < ROWS; y++) {
    let start = 0;
    for (let x = 1; x <= COLS; x++) {
      const cur = x < COLS ? colorOf(grid[idx(x, y)]) : 0;
      const first = colorOf(grid[idx(start, y)]);
      if (cur === 0 || cur !== first) {
        if (first !== 0 && x - start >= 4) {
          for (let k = start; k < x; k++) hits.add(idx(k, y));
        }
        start = x;
      }
    }
  }

  for (let x = 0; x < COLS; x++) {
    let start = 0;
    for (let y = 1; y <= ROWS; y++) {
      const cur = y < ROWS ? colorOf(grid[idx(x, y)]) : 0;
      const first = colorOf(grid[idx(x, start)]);
      if (cur === 0 || cur !== first) {
        if (first !== 0 && y - start >= 4) {
          for (let k = start; k < y; k++) hits.add(idx(x, k));
        }
        start = y;
      }
    }
  }

  return [...hits];
}

/**
 * Let pill halves fall independently until stable. Viruses never move.
 * Mutates the grid, returns true if anything moved.
 */
export function applyGravity(grid) {
  let movedAny = false;
  let moved = true;
  while (moved) {
    moved = false;
    for (let x = 0; x < COLS; x++) {
      for (let y = ROWS - 2; y >= 0; y--) {
        const i = idx(x, y);
        const j = i + COLS;
        if (isPill(grid[i]) && grid[j] === 0) {
          grid[j] = grid[i];
          grid[i] = 0;
          moved = true;
          movedAny = true;
        }
      }
    }
  }
  return movedAny;
}

export function countViruses(grid) {
  let n = 0;
  for (let i = 0; i < grid.length; i++) if (isVirus(grid[i])) n++;
  return n;
}

export function countVirusesByColor(grid) {
  const out = { 1: 0, 2: 0, 3: 0 };
  for (let i = 0; i < grid.length; i++) {
    if (isVirus(grid[i])) out[colorOf(grid[i])]++;
  }
  return out;
}

/**
 * Multijugador: only a combo of 2+ viruses cleared at the same time sends
 * viruses to the rival. 2 cleared -> 1 sent, 3 -> 2, and so on.
 */
export function sabotageCount(virusesCleared) {
  const n = Math.max(0, Math.floor(Number(virusesCleared) || 0));
  return n >= 2 ? n - 1 : 0;
}
