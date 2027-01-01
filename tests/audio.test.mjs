import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS, TRACK_LENGTH, trackForLevel, noteFreq } from '../public/js/audio.js';

test('noteFreq converts note names to frequencies', () => {
  assert.ok(Math.abs(noteFreq('A4') - 440) < 0.01);
  assert.ok(Math.abs(noteFreq('C4') - 261.63) < 0.5);
  assert.ok(Math.abs(noteFreq('C#4') - 277.18) < 0.5);
  assert.ok(noteFreq('Bb3') > 0);
  assert.equal(noteFreq('nope'), 0);
});

test('every track is complete: 64 steps in all layers, no NaN notes', () => {
  for (const [id, t] of Object.entries(TRACKS)) {
    assert.equal(t.id, id);
    for (const layer of ['bass', 'arp', 'lead']) {
      assert.equal(t[layer].length, TRACK_LENGTH, `${id}.${layer} length`);
      for (const f of t[layer]) {
        assert.ok(Number.isFinite(f) && f >= 0, `${id}.${layer} has a bad note ${f}`);
      }
      assert.ok(t[layer].some((f) => f > 0), `${id}.${layer} must have notes`);
    }
    assert.equal(t.kick.length, 16, `${id}.kick`);
    assert.equal(t.hat.length, 16, `${id}.hat`);
    assert.ok(t.bpm >= 60 && t.bpm <= 200, `${id}.bpm`);
  }
});

test('levels pick different tracks across the game', () => {
  assert.equal(trackForLevel(0), 'lab');
  assert.equal(trackForLevel(4), 'lab');
  assert.equal(trackForLevel(5), 'frost');
  assert.equal(trackForLevel(9), 'frost');
  assert.equal(trackForLevel(10), 'core');
  assert.equal(trackForLevel(14), 'core');
  assert.equal(trackForLevel(15), 'final');
  assert.equal(trackForLevel(20), 'final');
  const distinct = new Set([0, 5, 10, 15].map(trackForLevel));
  assert.equal(distinct.size, 4);
});
