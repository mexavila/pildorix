import test from 'node:test';
import assert from 'node:assert/strict';
import { createGestures, stickDirection } from '../public/js/gestures.js';

test('a short tap rotates clockwise', () => {
  const g = createGestures({ step: 30 });
  g.down(100, 100, 0);
  assert.deepEqual(g.move(102, 101, 40), []);
  assert.deepEqual(g.up(102, 101, 80), ['rotate']);
});

test('a long press is not a tap', () => {
  const g = createGestures({ step: 30, tapMs: 260 });
  g.down(100, 100, 0);
  assert.deepEqual(g.up(100, 100, 500), []);
});

test('horizontal drag moves one step per cell of travel', () => {
  const g = createGestures({ step: 30 });
  g.down(100, 100, 0);
  assert.deepEqual(g.move(115, 100, 16), []);
  assert.deepEqual(g.move(130, 100, 32), ['right']);
  assert.deepEqual(g.move(160, 100, 60), ['right']);
  assert.deepEqual(g.move(90, 100, 100), ['left', 'left']);
  assert.deepEqual(g.up(90, 100, 140), []);
});

test('slow downward drag soft-drops once per cell', () => {
  const g = createGestures({ step: 30 });
  g.down(100, 100, 0);
  assert.deepEqual(g.move(100, 115, 60), []);
  assert.deepEqual(g.move(100, 130, 140), ['down']);
  assert.deepEqual(g.move(100, 160, 220), ['down']);
  assert.deepEqual(g.up(100, 160, 300), []);
});

test('fast downward flick is a hard drop, never a soft drop', () => {
  const g = createGestures({ step: 30, flickMin: 26, flickSpeed: 0.55 });
  g.down(100, 100, 0);
  assert.deepEqual(g.move(100, 125, 10), []);
  assert.deepEqual(g.move(100, 150, 20), []);
  assert.deepEqual(g.move(100, 175, 30), []);
  assert.deepEqual(g.up(100, 175, 36), ['drop']);
});

test('a fast flick released after a short move still drops', () => {
  const g = createGestures({ step: 30, flickMin: 26, flickSpeed: 0.55 });
  g.down(100, 100, 0);
  assert.deepEqual(g.move(100, 128, 20), []);
  assert.deepEqual(g.up(100, 128, 24), ['drop']);
});

test('a downward release with no speed is not a drop', () => {
  const g = createGestures({ step: 30, flickSpeed: 0.55 });
  g.down(100, 100, 0);
  g.move(100, 115, 100);
  g.move(100, 140, 300);
  assert.deepEqual(g.up(100, 140, 500), []);
});

test('mixing horizontal drag and downward drag cancels the flick', () => {
  const g = createGestures({ step: 30 });
  g.down(100, 100, 0);
  assert.deepEqual(g.move(130, 100, 20), ['right']);
  assert.deepEqual(g.move(130, 160, 30), []);
  assert.deepEqual(g.up(130, 160, 32), []);
});

test('step can follow the on-screen cell size', () => {
  let cell = 48;
  const g = createGestures({ step: () => cell });
  g.down(0, 0, 0);
  assert.deepEqual(g.move(40, 0, 10), []);
  assert.deepEqual(g.move(48, 0, 20), ['right']);
  cell = 24;
  assert.deepEqual(g.move(72, 0, 30), ['right']);
});

test('cancel discards the gesture in progress', () => {
  const g = createGestures({ step: 30 });
  g.down(100, 100, 0);
  g.cancel();
  assert.deepEqual(g.up(102, 101, 40), []);
});

test('virtual joystick maps its vector to a cardinal direction', () => {
  assert.equal(stickDirection(0, 0), null);
  assert.equal(stickDirection(0.2, -0.2), null, 'inside the dead zone');
  assert.equal(stickDirection(-1, 0), 'left');
  assert.equal(stickDirection(1, 0), 'right');
  assert.equal(stickDirection(0, -1), 'down');
  assert.equal(stickDirection(0, 1), 'up');
  assert.equal(stickDirection(0.8, 0.5), 'right', 'horizontal wins when clearly sideways');
  assert.equal(stickDirection(0.3, -0.9), 'down');
  assert.equal(stickDirection(0.7, 0), 'right', 'threshold can be lowered');
  assert.equal(stickDirection(0.4, 0, 0.35), 'right');
});
