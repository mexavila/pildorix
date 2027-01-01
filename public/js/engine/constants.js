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

export const MAX_VIRUSES = 84;

/** Level 0 -> 4 viruses, +4 per level, capped at 84 (level 20). */
export function virusCountForLevel(level) {
  const l = Math.max(0, Math.min(MAX_LEVEL, Math.floor(level)));
  return Math.min(4 * l + 4, MAX_VIRUSES);
}

/**
 * Clamp an explicit virus count to the playable range (1..MAX_VIRUSES).
 * Returns null when no usable number was given (caller falls back to the level).
 */
export function clampViruses(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return null;
  return Math.max(1, Math.min(MAX_VIRUSES, n));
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

/** Every 2 minutes of play the pills fall one speed step faster. */
export const SPEEDUP_EVERY_MS = 120000;
/** Each step shortens the fall interval by 15%. */
export const SPEEDUP_FACTOR = 0.85;
/** Safety floor so the pill never becomes unplayable fast. */
export const MIN_FALL_INTERVAL = 60;

/**
 * Milliseconds per gravity row for a given level, speed and elapsed play time.
 * Every SPEEDUP_EVERY_MS elapsed, the interval shrinks by SPEEDUP_FACTOR.
 */
export function fallInterval(level, speedKey = 'med', elapsedMs = 0) {
  const base = (SPEEDS[speedKey] || SPEEDS.med).interval;
  const l = Math.max(0, Math.min(MAX_LEVEL, Math.floor(level)));
  const steps = Math.max(0, Math.floor(elapsedMs / SPEEDUP_EVERY_MS));
  const byLevel = base * Math.pow(0.93, l);
  const byTime = byLevel * Math.pow(SPEEDUP_FACTOR, steps);
  return Math.max(MIN_FALL_INTERVAL, Math.round(byTime));
}

/** Orientation -> offset of half "b" relative to half "a". 0:R 1:D 2:L 3:U */
export const B_OFFSETS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
