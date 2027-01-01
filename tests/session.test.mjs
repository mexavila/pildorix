import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLS,
  ROWS,
  EMPTY,
  RED,
  YELLOW,
  BLUE,
  VIRUS_OFFSET,
  virusCountForLevel,
  fallInterval,
  SPEEDUP_EVERY_MS,
  colorOf,
  isVirus,
} from '../public/js/engine/constants.js';
import { idx, findMatches, applyGravity, countViruses, sabotageCount } from '../public/js/engine/rules.js';
import { GameSession, STATE } from '../public/js/engine/GameSession.js';

const V = (c) => c + VIRUS_OFFSET;
const emptyGrid = () => new Array(COLS * ROWS).fill(EMPTY);

test('virus counts follow the level curve', () => {
  assert.equal(virusCountForLevel(0), 4);
  assert.equal(virusCountForLevel(1), 8);
  assert.equal(virusCountForLevel(4), 20);
  assert.equal(virusCountForLevel(19), 80);
  assert.equal(virusCountForLevel(20), 84);
  assert.equal(virusCountForLevel(99), 84);
});

test('fall speed increases with level', () => {
  assert.ok(fallInterval(0, 'med') > fallInterval(5, 'med'));
  assert.ok(fallInterval(0, 'low') > fallInterval(0, 'med'));
  assert.ok(fallInterval(0, 'med') > fallInterval(0, 'high'));
});

test('findMatches detects horizontal and vertical runs of 4+', () => {
  const g = emptyGrid();
  // horizontal: (0..3, 5) red
  for (let x = 0; x < 4; x++) g[idx(x, 5)] = RED;
  // vertical: (6, 10..13) viruses of yellow
  for (let y = 10; y < 14; y++) g[idx(6, y)] = V(YELLOW);
  const hits = findMatches(g);
  assert.equal(hits.length, 8);

  // a run of 3 must not match
  const g3 = emptyGrid();
  for (let x = 0; x < 3; x++) g3[idx(x, 2)] = BLUE;
  assert.equal(findMatches(g3).length, 0);

  // a run of 5 matches all 5
  const g5 = emptyGrid();
  for (let x = 0; x < 5; x++) g5[idx(x, 1)] = BLUE;
  assert.equal(findMatches(g5).length, 5);
});

test('mixed virus + pill runs count together by colour', () => {
  const g = emptyGrid();
  g[idx(1, 8)] = V(RED);
  g[idx(2, 8)] = V(RED);
  g[idx(3, 8)] = RED;
  g[idx(4, 8)] = RED;
  assert.equal(findMatches(g).length, 4);
});

test('gravity drops pill halves but never viruses', () => {
  const g = emptyGrid();
  g[idx(2, 3)] = RED; // pill half floating
  g[idx(5, 15)] = V(BLUE); // virus on the floor
  g[idx(2, 7)] = YELLOW; // pill half above the virus col
  applyGravity(g);
  assert.equal(g[idx(2, 15)], YELLOW);
  assert.equal(g[idx(2, 14)], RED);
  assert.equal(g[idx(5, 15)], V(BLUE));
});

test('gravity lets pill halves stack on each other and settle', () => {
  const g = emptyGrid();
  g[idx(0, 0)] = RED;
  g[idx(0, 3)] = BLUE;
  g[idx(0, 9)] = YELLOW;
  applyGravity(g);
  assert.equal(g[idx(0, 15)], YELLOW);
  assert.equal(g[idx(0, 14)], BLUE);
  assert.equal(g[idx(0, 13)], RED);
});

test('session starts with the right number of viruses', () => {
  const s = new GameSession({ level: 2, seed: 42 }).start();
  assert.equal(countViruses(s.grid), virusCountForLevel(2));
  assert.equal(s.state, STATE.SPAWN);
});

test('explicit starting virus count overrides the level curve', () => {
  const s = new GameSession({ level: 2, seed: 42, viruses: 10 }).start();
  assert.equal(countViruses(s.grid), 10);
  assert.equal(s.virusesTotal, 10);
  assert.equal(s.snapshot().viruses, 10);
  assert.equal(findMatches(s.grid).length, 0);
});

test('explicit virus count is clamped and falls back to the level when absent', () => {
  assert.equal(new GameSession({ level: 0, seed: 1, viruses: 0 }).start().virusesTotal, 1);
  assert.equal(new GameSession({ level: 0, seed: 1, viruses: 999 }).start().virusesTotal, 84);
  assert.equal(new GameSession({ level: 3, seed: 1, viruses: null }).start().virusesTotal, virusCountForLevel(3));
  assert.equal(new GameSession({ level: 3, seed: 1, viruses: 'abc' }).start().virusesTotal, virusCountForLevel(3));
});

test('same seed and explicit virus count produce identical boards', () => {
  const a = new GameSession({ level: 1, seed: 21, viruses: 30 }).start();
  const b = new GameSession({ level: 1, seed: 21, viruses: 30 }).start();
  assert.deepEqual(a.grid, b.grid);
});

test('explicit virus counts never start with a completed line', () => {
  for (const viruses of [1, 7, 25, 50, 84]) {
    for (let seed = 1; seed <= 10; seed++) {
      const s = new GameSession({ level: 5, speed: 'med', seed, viruses }).start();
      assert.equal(countViruses(s.grid), viruses, `expected ${viruses} viruses`);
      assert.equal(findMatches(s.grid).length, 0, `viruses ${viruses} seed ${seed} starts with a line of 4`);
    }
  }
});

test('session spawns a pill and lets it fall to the floor and lock', () => {
  const s = new GameSession({ level: 0, seed: 5 }).start();
  // finish spawn delay
  s.update(300);
  assert.equal(s.state, STATE.FALLING);
  assert.ok(s.active);
  // keep a virus on the board so the bottle is not "won" when the pill locks
  for (let i = 0; i < s.grid.length; i++) {
    if (isVirus(s.grid[i])) s.grid[i] = EMPTY;
  }
  s.grid[idx(7, 0)] = V(BLUE);
  // drop to the bottom
  for (let i = 0; i < 40; i++) s.update(1000);
  // pill must have locked at the bottom and a fresh pill should be falling
  assert.equal(s.state, STATE.FALLING, 'after locking, a fresh pill should be falling');
  const bottom = [];
  for (let x = 0; x < COLS; x++) bottom.push(s.grid[idx(x, ROWS - 1)]);
  assert.ok(bottom.some((c) => c !== EMPTY), 'first pill should rest on the floor');
});

test('rotating around the pivot works and kicks against walls', () => {
  const s = new GameSession({ level: 0, seed: 9 }).start();
  s.update(300);
  s.active = { x: 0, y: 5, orientation: 0, colorA: RED, colorB: BLUE };
  s.rotate(1); // CW -> vertical down at col 0
  assert.equal(s.active.orientation, 1);
  assert.equal(s.active.x, 0);
  s.rotate(1); // CW -> horizontal with b left: needs kick to the right
  assert.equal(s.active.orientation, 2);
  assert.equal(s.active.x, 1, 'wall kick shifts the pivot so b stays on the board');
  s.rotate(1); // CW -> vertical up
  assert.equal(s.active.orientation, 3);
  s.rotate(1); // back to horizontal
  assert.equal(s.active.orientation, 0);
});

test('hardDrop locks at the bottom and clears 4 in a row', () => {
  const s = new GameSession({ level: 0, seed: 11 }).start();
  s.update(300);
  // wipe the board: a red row of 3 pills waiting for the vertical pill in col 0
  s.grid.fill(EMPTY);
  s.grid[idx(1, 15)] = RED;
  s.grid[idx(2, 15)] = RED;
  s.grid[idx(3, 15)] = RED;
  s.grid[idx(7, 0)] = V(BLUE); // keeps the bottle non-empty
  s.active = { x: 0, y: 0, orientation: 1, colorA: RED, colorB: RED };
  s.hardDrop();
  assert.equal(s.chain, 1);
  assert.ok(s.score > 0);
  s.drainEvents();
  s.update(250); // finish clearing: the 4 red cells at row 15 disappear
  assert.equal(s.grid[idx(1, 15)], EMPTY);
  assert.equal(s.grid[idx(2, 15)], EMPTY);
  assert.equal(s.grid[idx(3, 15)], EMPTY);
  // the upper pill half at (0,14) survives and falls to the floor
  assert.equal(s.state, STATE.GRAVITY);
  assert.equal(s.grid[idx(0, 15)], RED);
  s.update(100); // gravity pause -> back to falling
  assert.equal(s.state, STATE.FALLING);
});

test('chain reactions cascade and multiply score', () => {
  const s = new GameSession({ level: 0, seed: 3 }).start();
  s.update(300);
  s.grid.fill(EMPTY);
  // Row 14 = 3 red pills waiting for the vertical red pill in col 3.
  // Row 13 = 3 blue pills. Col 3 row 15 is a blue support so the pill rests at y=13..14.
  for (let x = 0; x < 3; x++) {
    s.grid[idx(x, 14)] = RED;
    s.grid[idx(x, 13)] = BLUE;
  }
  s.grid[idx(3, 15)] = BLUE;
  s.grid[idx(7, 15)] = V(YELLOW); // keeps the bottle alive
  s.active = { x: 3, y: 0, orientation: 1, colorA: RED, colorB: RED };
  s.hardDrop(); // lands at (3,13),(3,14)
  assert.equal(s.chain, 1, 'red row of 4 clears first');
  assert.equal(s.state, STATE.CLEARING);
  s.drainEvents();
  s.update(250); // finish the red clear, gravity drops the blue row
  assert.equal(s.state, STATE.GRAVITY);
  s.update(100); // gravity pause ends, board re-resolved
  assert.equal(s.chain, 2, 'blue row of 4 clears as a chain');
  const events = s.drainEvents();
  const chain2 = events.find((e) => e.type === 'clear' && e.chain === 2);
  assert.ok(chain2, 'chain 2 clear event emitted');
  assert.ok(chain2.gained > 0);
});

test('winning clears the bottle and reports WIN', () => {
  const s = new GameSession({ level: 0, seed: 2 }).start();
  s.update(300);
  s.grid.fill(EMPTY);
  s.grid[idx(0, 15)] = V(RED);
  s.grid[idx(1, 15)] = V(RED);
  s.grid[idx(2, 15)] = V(RED);
  s.grid[idx(3, 15)] = V(RED);
  s.active = { x: 0, y: 0, orientation: 0, colorA: RED, colorB: RED };
  s.hardDrop();
  s.update(250);
  assert.equal(s.state, STATE.WIN);
  assert.equal(s.finished, true);
  assert.equal(s.won, true);
  const ev = s.drainEvents();
  assert.ok(ev.some((e) => e.type === 'win'));
});

test('game over when the bottle neck is blocked', () => {
  const s = new GameSession({ level: 0, seed: 8 }).start();
  s.update(300);
  // Block the spawn cells with two differently coloured viruses so no row clears.
  s.grid[idx(3, 0)] = V(BLUE);
  s.grid[idx(4, 0)] = V(RED);
  s.hardDrop(); // locks the active pill at the bottom, then the next spawn is blocked
  for (let i = 0; i < 10; i++) s.update(250);
  assert.equal(s.state, STATE.GAME_OVER);
  assert.equal(s.finished, true);
  assert.equal(s.won, false);
});

test('determinism: same seed + level produces identical boards', () => {
  const a = new GameSession({ level: 3, seed: 777 }).start();
  const b = new GameSession({ level: 3, seed: 777 }).start();
  assert.deepEqual(a.grid, b.grid);
});

test('battle seed sharing: same seed, different levels still deterministic', () => {
  const a = new GameSession({ level: 1, seed: 50 }).start();
  const b = new GameSession({ level: 1, seed: 50 }).start();
  for (let i = 0; i < 40; i++) {
    a.update(50);
    b.update(50);
  }
  assert.deepEqual(a.grid, b.grid);
  assert.deepEqual(a.active, b.active);
});

test('starting boards never contain an already-completed virus line', () => {
  for (let level = 0; level <= 20; level++) {
    for (let seed = 1; seed <= 25; seed++) {
      const s = new GameSession({ level, speed: 'med', seed }).start();
      assert.equal(
        findMatches(s.grid).length,
        0,
        `level ${level} seed ${seed} starts with a line of 4 already formed`
      );
    }
  }
});

test('spawnRandomVirus adds a virus in an empty non-spawn cell and never completes a line', () => {
  const s = new GameSession({ level: 1, seed: 4 }).start();
  s.update(300);
  const before = countViruses(s.grid);
  const placed = s.spawnRandomVirus(3);
  assert.equal(placed, 3);
  assert.equal(countViruses(s.grid), before + 3);
  assert.equal(findMatches(s.grid).length, 0, 'sabotage viruses must not form a line of 4');
  for (let x = 0; x < COLS; x++) {
    assert.equal(s.grid[idx(x, 0)], EMPTY, 'top row stays free');
    assert.equal(s.grid[idx(x, 1)], EMPTY, 'row 1 stays free');
  }
});

test('spawnRandomVirus does nothing on a finished session', () => {
  const s = new GameSession({ level: 0, seed: 6 }).start();
  s.update(300);
  s.grid.fill(EMPTY);
  s.finished = true;
  assert.equal(s.spawnRandomVirus(2), 0);
});

test('sabotage only triggers on a combo of 2+ viruses: 2->1, 3->2, 4->3', () => {
  assert.equal(sabotageCount(0), 0);
  assert.equal(sabotageCount(1), 0, 'one virus alone sends nothing');
  assert.equal(sabotageCount(2), 1);
  assert.equal(sabotageCount(3), 2);
  assert.equal(sabotageCount(4), 3);
  assert.equal(sabotageCount(7), 6);
});

test('fall interval drops one step every 2 minutes of play', () => {
  const base = fallInterval(0, 'med', 0);
  assert.equal(fallInterval(0, 'med', 60000), base, 'before 2 minutes nothing changes');
  assert.ok(fallInterval(0, 'med', SPEEDUP_EVERY_MS) < base, 'at 2 minutes it is faster');
  assert.ok(fallInterval(0, 'med', SPEEDUP_EVERY_MS * 2) < fallInterval(0, 'med', SPEEDUP_EVERY_MS));
  assert.equal(fallInterval(5, 'high', 0), fallInterval(5, 'high', 1000), 'level formula untouched');
});

test('session speed step increases after 2 minutes of updates', () => {
  const s = new GameSession({ level: 0, speed: 'med', seed: 12 }).start();
  const initial = s.fallIntervalMs;
  for (let i = 0; i < 119; i++) s.update(1000);
  assert.equal(s.fallIntervalMs, initial, 'no speedup before 2 minutes');
  s.update(1000);
  assert.ok(s.elapsedMs >= SPEEDUP_EVERY_MS);
  assert.equal(s.speedSteps, 1);
  assert.ok(s.fallIntervalMs < initial, 'after 2 minutes the pill falls faster');
  const ev = s.drainEvents();
  assert.ok(ev.some((e) => e.type === 'speedup'));
});
