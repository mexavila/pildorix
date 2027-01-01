// Pildorix game session — pure logic, deterministic, no DOM.
// One session = one bottle (1P, one side of a 2P battle, or one online side).

import {
  COLS,
  ROWS,
  EMPTY,
  VIRUS_OFFSET,
  B_OFFSETS,
  fallInterval,
  SPEEDUP_EVERY_MS,
  virusCountForLevel,
  clampViruses,
  colorOf,
  isVirus,
} from './constants.js';
import { hashSeed, mulberry32, shuffle } from './rng.js';
import { idx, findMatches, applyGravity, countViruses } from './rules.js';

export const STATE = {
  IDLE: 'idle',
  SPAWN: 'spawn',
  FALLING: 'falling',
  CLEARING: 'clearing',
  GRAVITY: 'gravity',
  GAME_OVER: 'gameover',
  WIN: 'win',
};

const SPAWN_X = 3;
const SPAWN_Y = 0;
const CLEAR_DURATION = 220;
const GRAVITY_PAUSE = 70;
const CLEAR_BONUS = 1500;

/** Chain multiplier for clearing N groups in a row: 200, 400, 800, 1600... */
function chainMultiplier(chain) {
  return Math.pow(2, Math.min(Math.max(chain, 1) - 1, 9));
}

export class GameSession {
  /**
   * @param {{level?: number, speed?: string, seed?: number, viruses?: number|null}} opts
   *   viruses: explicit starting virus count; null/undefined keeps the level curve.
   */
  constructor({ level = 0, speed = 'med', seed = 1, viruses = null } = {}) {
    this.level = level;
    this.speed = speed;
    this.levelId = level + 1;
    this.seed = seed >>> 0;
    this.viruses = clampViruses(viruses);
    this.rng = mulberry32(hashSeed(`${this.seed}:${level}:${speed}:${this.viruses ?? 'auto'}`));

    this._grid = new Array(COLS * ROWS).fill(EMPTY);

    this.score = 0;
    this.lines = 0; // total pieces cleared
    this.virusesCleared = 0;
    this.virusesTotal = 0;
    this.chain = 0;
    this.maxChain = 0;
    this.state = STATE.IDLE;

    this.cellState = new Array(COLS * ROWS).fill(0); // 0 normal, 1 virus pop-in
    this.cellAge = new Array(COLS * ROWS).fill(0); // 0..1 pop-in progress
    this.cellAnim = new Array(COLS * ROWS).fill(0); // 0..1 lock squash animation

    this.active = null; // {x, y, orientation, colorA, colorB}
    this.nextPill = null;
    this.fallTimer = 0;
    this.clearTimer = 0;
    this.clearCells = [];
    this.lockDelay = 0;
    this.spawnDelay = 0;
    this.events = [];

    this.particles = [];
    this.floaters = [];

    this.flash = 0;
    this.finished = false;
    this.won = false;

    /** Play time accumulated in the current stage (ms). */
    this.elapsedMs = 0;
    this.speedSteps = 0;
    this.fallIntervalMs = fallInterval(level, speed, 0);
  }

  get grid() {
    return this._grid;
  }

  // ---------- setup
  start() {
    this._grid.fill(EMPTY);
    this.cellState.fill(0);
    this.cellAge.fill(0);
    this.cellAnim.fill(0);
    this.score = 0;
    this.lines = 0;
    this.virusesCleared = 0;
    this.virusesTotal = 0;
    this.chain = 0;
    this.maxChain = 0;
    this.finished = false;
    this.won = false;
    this.flash = 0;
    this.particles = [];
    this.floaters = [];
    this.clearCells = [];
    this.elapsedMs = 0;
    this.speedSteps = 0;
    this.fallIntervalMs = fallInterval(this.level, this.speed, 0);

    this._placeViruses();
    this.active = null;
    this.nextPill = this._makePill();
    this.state = STATE.SPAWN;
    this.spawnDelay = 260;
    this.fallTimer = 0;
    this.lockDelay = 0;
    this._emit('start');
    return this;
  }

  /** Number of viruses a fresh bottle starts with (explicit count or level curve). */
  get initialViruses() {
    return this.viruses ?? virusCountForLevel(this.level);
  }

  _placeViruses() {
    const total = this.initialViruses;
    this.virusesTotal = total;

    // Spread across the three colours as evenly as possible.
    const perColor = [Math.floor(total / 3), Math.floor(total / 3), Math.floor(total / 3)];
    let rem = total - perColor[0] - perColor[1] - perColor[2];
    for (let i = 0; rem > 0; i = (i + 1) % 3) {
      perColor[i]++;
      rem--;
    }

    // Columns get an even share of the viruses, bottom rows first; top 4 rows
    // stay as a buffer so the bottle never starts near the neck.
    const top = 4;
    const maxPerCol = Math.max(1, Math.ceil(total / COLS));
    const colCount = new Array(COLS).fill(0);
    const used = new Set();
    const cells = [];

    const addCell = (x, y) => {
      const key = y * COLS + x;
      if (used.has(key)) return false;
      if (cells.length >= total) return false;
      if (colCount[x] >= maxPerCol) return false;
      used.add(key);
      colCount[x]++;
      cells.push({ x, y });
      return true;
    };

    // Pass 1: bottom-up with occasional gaps for organic layouts.
    for (let y = ROWS - 1; y >= top && cells.length < total; y--) {
      for (let x = 0; x < COLS && cells.length < total; x++) {
        if (this.rng() < 0.1) continue;
        addCell(x, y);
      }
    }
    // Pass 2: fill any holes the random pass left behind.
    for (let y = ROWS - 1; y >= top && cells.length < total; y--) {
      for (let x = 0; x < COLS && cells.length < total; x++) {
        addCell(x, y);
      }
    }

    // Assign colours so that no four of the same colour line up on the starting
    // board: an existing line would clear itself on the first lock, making the
    // stage finish with any move. Retry with a fresh colour order, then repair
    // by swapping colours if a greedy pass still leaves a line.
    let clean = false;
    for (let attempt = 0; attempt < 12 && !clean; attempt++) {
      const order = shuffle([1, 2, 3], this.rng);
      const supply = perColor.slice();
      for (const cell of cells) {
        const i = idx(cell.x, cell.y);
        this._grid[i] = EMPTY;
        let chosen = 0;
        for (let k = 0; k < 3; k++) {
          const c = order[k];
          if (supply[c - 1] <= 0) continue;
          if (this._wouldMakeVirusLine(cell.x, cell.y, c)) continue;
          chosen = c;
          break;
        }
        if (!chosen) chosen = order.find((c) => supply[c - 1] > 0) || 0;
        if (!chosen) break;
        supply[chosen - 1]--;
        this._grid[i] = chosen + VIRUS_OFFSET;
        this.cellState[i] = 1;
        this.cellAge[i] = 0;
      }
      clean = findMatches(this._grid).length === 0;
    }
    if (!clean) this._repairVirusLines();
  }

  /** True if placing a virus of `color` at (x, y) completes a horizontal or vertical run of 4. */
  _wouldMakeVirusLine(x, y, color) {
    const run = (dx, dy) => {
      let n = 0;
      let cx = x + dx;
      let cy = y + dy;
      while (this.inBounds(cx, cy) && colorOf(this._grid[idx(cx, cy)]) === color) {
        n++;
        cx += dx;
        cy += dy;
      }
      return n;
    };
    return run(-1, 0) + run(1, 0) + 1 >= 4 || run(0, -1) + run(0, 1) + 1 >= 4;
  }

  /**
   * Sabotage: drop `count` random viruses into empty cells. Never blocks the
   * bottle neck (top two rows) and never completes a line of 4, so the board
   * stays stable. Returns how many were actually placed.
   */
  spawnRandomVirus(count = 1) {
    if (this.finished) return 0;
    let placed = 0;
    for (let n = 0; n < count; n++) {
      const active = new Set(this.activeCells().map((c) => idx(c.x, c.y)));
      const candidates = [];
      for (let i = 0; i < this._grid.length; i++) {
        if (this._grid[i] !== EMPTY || active.has(i)) continue;
        const x = i % COLS;
        const y = (i - x) / COLS;
        if (y < 2) continue;
        candidates.push({ x, y });
      }
      if (!candidates.length) break;
      for (let i = candidates.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
      }
      let done = false;
      outer: for (const cell of candidates.slice(0, 48)) {
        for (const color of [1, 2, 3].sort(() => Math.random() - 0.5)) {
          if (this._wouldMakeVirusLine(cell.x, cell.y, color)) continue;
          const i = idx(cell.x, cell.y);
          this._grid[i] = color + VIRUS_OFFSET;
          this.cellState[i] = 1;
          this.cellAge[i] = 0;
          this.virusesTotal++;
          placed++;
          done = true;
          break outer;
        }
      }
      if (!done) break;
    }
    return placed;
  }

  /** Last-resort fix: swap colours between viruses until no line of 4 remains. */
  _repairVirusLines() {
    const total = this._grid.length;
    for (let pass = 0; pass < 400; pass++) {
      const hits = findMatches(this._grid);
      if (hits.length === 0) return true;
      let improved = false;
      for (const i of hits) {
        for (let j = 0; j < total && !improved; j++) {
          if (j === i || !isVirus(this._grid[j]) || this._grid[j] === this._grid[i]) continue;
          const a = this._grid[i];
          const b = this._grid[j];
          this._grid[i] = b;
          this._grid[j] = a;
          if (findMatches(this._grid).length < hits.length) improved = true;
          else {
            this._grid[i] = a;
            this._grid[j] = b;
          }
        }
        if (improved) break;
      }
      if (!improved) break;
    }
    return findMatches(this._grid).length === 0;
  }

  _makePill() {
    return {
      colorA: 1 + Math.floor(this.rng() * 3),
      colorB: 1 + Math.floor(this.rng() * 3),
    };
  }

  // ------------- utilities
  inBounds(x, y) {
    return x >= 0 && x < COLS && y >= 0 && y < ROWS;
  }

  /** Cells occupied by the active pill. A half above the neck (y<0) is hidden. */
  activeCells() {
    if (!this.active) return [];
    const a = this.active;
    const out = [];
    if (this.inBounds(a.x, a.y)) out.push({ x: a.x, y: a.y, color: a.colorA, half: 'a' });
    if (a.orientation !== -1) {
      const [dx, dy] = B_OFFSETS[a.orientation];
      const bx = a.x + dx;
      const by = a.y + dy;
      if (this.inBounds(bx, by)) out.push({ x: bx, y: by, color: a.colorB, half: 'b' });
    }
    return out;
  }

  /**
   * Can the pill occupy (x,y) with the given orientation? A half above the
   * neck (y = -1) is allowed and simply stays hidden until the pill drops.
   */
  _canPlace(x, y, orientation) {
    if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return false;
    if (this._grid[idx(x, y)] !== EMPTY) return false;
    if (orientation === -1) return true;
    const [dx, dy] = B_OFFSETS[orientation];
    const bx = x + dx;
    const by = y + dy;
    if (bx < 0 || bx >= COLS || by >= ROWS) return false;
    if (by < 0) return true; // hidden above the neck
    return this._grid[idx(bx, by)] === EMPTY;
  }

  _isMovable() {
    return this.state === STATE.FALLING && this.active !== null && !this.finished;
  }

  // ---------- input
  moveLeft() {
    if (!this._isMovable()) return false;
    const a = this.active;
    if (this._canPlace(a.x - 1, a.y, a.orientation)) {
      a.x--;
      this._emit('move', { dir: -1 });
      return true;
    }
    return false;
  }

  moveRight() {
    if (!this._isMovable()) return false;
    const a = this.active;
    if (this._canPlace(a.x + 1, a.y, a.orientation)) {
      a.x++;
      this._emit('move', { dir: 1 });
      return true;
    }
    return false;
  }

  /**
   * Rotate around the pivot half "a". dir=+1 clockwise, -1 counter-clockwise.
   * Wall / floor kicks: try shifting the pivot sideways, then lifting it.
   */
  rotate(dir = 1) {
    if (!this._isMovable()) return false;
    const a = this.active;
    const next = (a.orientation + (dir > 0 ? 1 : 3)) % 4;
    const tries = [
      [0, 0],
      [-1, 0],
      [1, 0],
      [0, -1],
      [-2, 0],
      [2, 0],
      [-1, -1],
      [1, -1],
    ];
    for (const [kx, ky] of tries) {
      if (this._canPlace(a.x + kx, a.y + ky, next)) {
        a.x += kx;
        a.y += ky;
        a.orientation = next;
        this._emit('rotate', { dir });
        return true;
      }
    }
    return false;
  }

  softDrop() {
    if (!this._isMovable()) return false;
    const a = this.active;
    this.fallTimer = 0;
    if (this._canPlace(a.x, a.y + 1, a.orientation)) {
      a.y++;
      this._emit('move', { dir: 0 });
      return true;
    }
    this.lockDelay = 1;
    return false;
  }

  hardDrop() {
    if (!this._isMovable()) return false;
    const a = this.active;
    let guard = 0;
    while (this._canPlace(a.x, a.y + 1, a.orientation) && guard++ < ROWS) a.y++;
    this.lockDelay = 0;
    this._lockPiece();
    return true;
  }

  // -------------- lock and clear
  _lockPiece() {
    if (!this.active) return;
    const a = this.active;
    for (const c of this.activeCells()) {
      const i = idx(c.x, c.y);
      this._grid[i] = c.color;
      this.cellState[i] = 0;
      this.cellAge[i] = 1;
      this.cellAnim[i] = 1;
    }
    this.active = null;
    this.chain = 0;
    this._emit('lock', { x: a.x, y: a.y });
    this._resolveBoard();
  }

  _resolveBoard() {
    const hits = findMatches(this._grid);
    if (hits.length === 0) {
      this.chain = 0;
      this._nextOrFinish();
      return;
    }

    this.chain++;
    if (this.chain > this.maxChain) this.maxChain = this.chain;

    let virusCleared = 0;
    for (const i of hits) if (isVirus(this._grid[i])) virusCleared++;
    const mult = chainMultiplier(this.chain);
    const gained = virusCleared * 200 * mult + (hits.length - virusCleared) * 100 * mult;

    this.score += gained;
    this.lines += hits.length;
    this.virusesCleared += virusCleared;

    this.clearCells = hits.map((i) => ({
      i,
      x: i % COLS,
      y: Math.floor(i / COLS),
      color: colorOf(this._grid[i]),
      virus: isVirus(this._grid[i]),
      t: 0,
    }));

    if (this.chain >= 2) {
      this.floaters.push({
        x: COLS / 2,
        y: 4,
        text: `CADENA x${this.chain}`,
        life: 900,
        maxLife: 900,
        big: true,
      });
    }

    this._emit('clear', {
      chain: this.chain,
      count: hits.length,
      viruses: virusCleared,
      gained,
      mult,
    });
    this.flash = Math.min(1, this.flash + (this.chain > 1 ? 0.8 : 0.4));
    this.state = STATE.CLEARING;
    this.clearTimer = 0;
  }

  _finishClear() {
    for (const c of this.clearCells) {
      this._grid[c.i] = EMPTY;
      this.cellState[c.i] = 0;
      this.cellAnim[c.i] = 0;
      this._spawnParticles(c.x, c.y, c.color, c.virus ? 14 : 8);
      if (c.virus) {
        this.floaters.push({
          x: c.x,
          y: c.y,
          text: '+200',
          life: 650,
          maxLife: 650,
          color: c.color,
        });
      }
    }

    this.clearCells = [];

    if (countViruses(this._grid) === 0) {
      this.score += CLEAR_BONUS;
      this.finished = true;
      this.won = true;
      this.state = STATE.WIN;
      this._emit('win', { score: this.score });
      return;
    }

    const moved = applyGravity(this._grid);
    if (moved) {
      // Falling pill halves should not keep the "just locked" squash effect.
      for (let i = 0; i < this._grid.length; i++) this.cellAnim[i] = 0;
      this._emit('gravity');
      this.state = STATE.GRAVITY;
      this.clearTimer = GRAVITY_PAUSE;
    } else {
      this._resolveBoard();
    }
  }

  _nextOrFinish() {
    if (countViruses(this._grid) === 0) {
      this.score += CLEAR_BONUS;
      this.finished = true;
      this.won = true;
      this.state = STATE.WIN;
      this._emit('win', { score: this.score });
      return;
    }
    this._spawnNext();
  }

  _spawnNext() {
    const pill = this.nextPill || this._makePill();
    this.nextPill = this._makePill();

    if (!this._canPlace(SPAWN_X, SPAWN_Y, 0)) {
      // Classic behaviour: game over when the pipe is blocked.
      this._gameOver();
      return;
    }
    this.active = {
      x: SPAWN_X,
      y: SPAWN_Y,
      orientation: 0,
      colorA: pill.colorA,
      colorB: pill.colorB,
    };
    this.fallTimer = 0;
    this.lockDelay = 0;
    this.state = STATE.FALLING;
    this._emit('spawn');
  }

  _gameOver() {
    this.finished = true;
    this.won = false;
    this.state = STATE.GAME_OVER;
    this.active = null;
    this._emit('gameover');
  }

  // ---------------- update
  update(dt) {
    this._updateVisuals(dt);
    if (this.finished) return;

    // Every 2 minutes of play the pills fall one speed step faster.
    if (dt > 0) {
      this.elapsedMs += dt;
      const steps = Math.floor(this.elapsedMs / SPEEDUP_EVERY_MS);
      if (steps > this.speedSteps) {
        this.speedSteps = steps;
        this.fallIntervalMs = fallInterval(this.level, this.speed, this.elapsedMs);
        this._emit('speedup', { steps });
      }
    }

    // pop-in for freshly spawned viruses, squash for locked pieces
    for (let i = 0; i < this.cellAge.length; i++) {
      if (this.cellState[i] === 1 && this.cellAge[i] < 1) {
        this.cellAge[i] = Math.min(1, this.cellAge[i] + dt / 260);
      }
      if (this.cellAnim[i] > 0) {
        this.cellAnim[i] = Math.max(0, this.cellAnim[i] - dt / 150);
      }
    }

    switch (this.state) {
      case STATE.SPAWN: {
        this.spawnDelay -= dt;
        if (this.spawnDelay <= 0) this._spawnNext();
        break;
      }
      case STATE.FALLING: {
        const a = this.active;
        if (this.lockDelay > 0) {
          this.lockDelay -= dt;
          if (this.lockDelay <= 0) {
            this._lockPiece();
            break;
          }
        }
        this.fallTimer += dt;
        if (this.fallTimer >= this.fallIntervalMs) {
          this.fallTimer -= this.fallIntervalMs;
          if (this._canPlace(a.x, a.y + 1, a.orientation)) {
            a.y++;
          } else {
            this._lockPiece();
          }
        }
        break;
      }
      case STATE.CLEARING: {
        this.clearTimer += dt;
        let done = true;
        for (const c of this.clearCells) {
          c.t += dt;
          if (c.t < CLEAR_DURATION) done = false;
        }
        if (done) this._finishClear();
        break;
      }
      case STATE.GRAVITY: {
        this.clearTimer -= dt;
        if (this.clearTimer <= 0) this._resolveBoard();
        break;
      }
      default:
        break;
    }
  }

  _updateVisuals(dt) {
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt / 300);
    if (this.particles.length) {
      for (const p of this.particles) {
        p.life -= dt;
        p.x += p.vx * (dt / 1000);
        p.y += p.vy * (dt / 1000);
        p.vy += p.gravity * (dt / 1000);
        p.vx *= 0.985;
      }
      this.particles = this.particles.filter((p) => p.life > 0);
      if (this.particles.length > 500) this.particles.splice(0, this.particles.length - 500);
    }
    if (this.floaters.length) {
      for (const f of this.floaters) f.life -= dt;
      this.floaters = this.floaters.filter((f) => f.life > 0);
    }
  }

  _spawnParticles(x, y, color, big) {
    const n = big ? 14 : 8;
    for (let k = 0; k < n; k++) {
      // Visual randomness uses Math.random so it never desyncs the seeded pill sequence.
      const ang = (Math.PI * 2 * k) / n + Math.random() * 0.9;
      const sp = 1.6 + Math.random() * 2.8;
      this.particles.push({
        x: x + 0.5,
        y: y + 0.5,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - 1.4,
        gravity: 6.5,
        life: 320 + Math.random() * 340,
        maxLife: 660,
        color,
        size: 2.5 + Math.random() * (big ? 4.5 : 3),
      });
    }
  }

  // ------------ events/API
  _emit(type, payload = {}) {
    this.events.push({ type, ...payload });
  }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  /** Serialisable snapshot (used for opponent rendering and net sync). */
  snapshot() {
    return {
      grid: this._grid.slice(),
      state: this.state,
      score: this.score,
      lines: this.lines,
      level: this.level,
      viruses: this.initialViruses,
      virusesLeft: countViruses(this._grid),
      virusesTotal: this.virusesTotal,
      active: this.active ? { ...this.active } : null,
      next: this.nextPill ? { ...this.nextPill } : null,
      done: this.finished,
      won: this.won,
    };
  }
}

export { STATE as GAME_STATE };
