// Core constants for the Pildorix rules engine (pure, no DOM).

export const COLS = 8;
export const ROWS = 16;

export const EMPTY = 0;
export const RED = 1;
export const YELLOW = 2;
export const BLUE = 3;

/** Pill halves store 1..3; viruses store color + VIRUS_OFFSET (4..6). */
export const VIRUS_OFFSET = 3;

export const COLORS = [RED, YELLOW, BLUE];
export const COLOR_NAMES = { [RED]: 'red', [YELLOW]: 'yellow', [BLUE]: 'blue' };

export const MAX_LEVEL = 20;

/** Level 0 -> 4 viruses, +4 per level, capped at 84 (level 20). */
export function virusCountForLevel(level) {
  const l = Math.max(0, Math.min(MAX_LEVEL, Math.floor(level)));
  return Math.min(4 * l + 4, 84);
}

export function colorOf(cell) {
  if (cell === EMPTY) return EMPTY;
  return cell >= RED + VIRUS_OFFSET ? cell - VIRUS_OFFSET : cell;
}

export function isVirus(cell) {
  return cell >= RED + VIRUS_OFFSET;
}

export function isPill(cell) {
  return cell >= RED && cell <= BLUE;
}

/** Fall speeds: milliseconds per row at level 0 (scaled down by level). */
export const SPEEDS = {
  low: { label: 'Lento', interval: 760 },
  med: { label: 'Normal', interval: 540 },
  high: { label: 'Rápido', interval: 360 },
};

export const SOFT_DROP_INTERVAL = 38;

/** Milliseconds per gravity row for a given level and speed. */
export function fallInterval(level, speedKey = 'med') {
  const base = (SPEEDS[speedKey] || SPEEDS.med).interval;
  const l = Math.max(0, Math.min(MAX_LEVEL, Math.floor(level)));
  return Math.max(70, Math.round(base * Math.pow(0.93, l)));
}

/** Orientation -> offset of half "b" relative to half "a". 0:R 1:D 2:L 3:U */
export const B_OFFSETS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
