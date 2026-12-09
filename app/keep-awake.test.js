'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createKeepAwake } = require('./keep-awake');

function fakeBlocker() {
  const started = new Set();
  let next = 1;
  const calls = [];
  return {
    calls,
    started,
    start(type) { calls.push(['start', type]); const id = next++; started.add(id); return id; },
    stop(id) { calls.push(['stop', id]); started.delete(id); },
    isStarted(id) { return started.has(id); },
  };
}

test('holds off system sleep while recording and lets go after', () => {
  const blocker = fakeBlocker();
  const awake = createKeepAwake(blocker);
  awake.set(true);
  assert.equal(awake.active(), true);
  assert.deepEqual(blocker.calls, [['start', 'prevent-app-suspension']]);
  awake.set(false);
  assert.equal(awake.active(), false);
  assert.equal(blocker.started.size, 0);
});

test('repeated state reports start one blocker and stop it once', () => {
  const blocker = fakeBlocker();
  const awake = createKeepAwake(blocker);
  awake.set(true);
  awake.set(true);
  awake.set(false);
  awake.set(false);
  assert.deepEqual(blocker.calls.map((c) => c[0]), ['start', 'stop']);
});

test('a blocker that throws never breaks recording', () => {
  const awake = createKeepAwake({
    start() { throw new Error('no power service'); },
    stop() {},
    isStarted() { return false; },
  });
  assert.doesNotThrow(() => awake.set(true));
  assert.equal(awake.active(), false);
  assert.doesNotThrow(() => awake.set(false));
});
