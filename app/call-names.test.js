'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('node:events');
const { createCallNamesSession, toSamples, readLine, kindOf, sidecarPath, APP_LAG_MS } = require('./call-names');
const { readCall } = require('./call-names-parse');

const zoomLine = (t, people, talking) => JSON.stringify({
  t, app: 'us.zoom.xos', windows: [{ id: 'zm.meeting.window.main', tree: { r: 'AXWindow', k: people.map((p) => ({
    r: 'AXTabGroup', d: `${p}, Computer audio unmuted${p === talking ? ', Active speaker' : ''}`,
  })) } }],
});

test('kinds of call app', () => {
  assert.strictEqual(kindOf('us.zoom.xos'), 'zoom');
  assert.strictEqual(kindOf('com.microsoft.teams2'), 'teams');
  assert.strictEqual(kindOf('Cisco-Systems.Spark'), 'webex');
  assert.strictEqual(kindOf('com.google.Chrome'), 'meet');
});

test('a helper line reads as who talks; errors and junk read as nothing', () => {
  const r = readLine(zoomLine(5, ['Ana Ruiz', 'Dana Smith'], 'Dana Smith'), readCall, []);
  assert.deepStrictEqual(r, { t: 5, ok: true, speaking: ['Dana Smith'], participants: ['Ana Ruiz', 'Dana Smith'], me: null });
  assert.deepStrictEqual(readLine('{"t":6,"error":"not-trusted"}', readCall, []),
    { t: 6, ok: false, speaking: [], participants: [], me: null, error: 'not-trusted' });
  assert.strictEqual(readLine('not json', readCall, []), null);
  assert.strictEqual(readLine('{"error":"x"}', readCall, []), null);
});

test('readings move to audio time: origin, the app lag and pauses taken off', () => {
  const r = (t, n = 2) => ({ t, ok: true, speaking: [], participants: Array.from({ length: n }, (_, i) => `P${i}`), me: null });
  const readings = [r(500), r(2000), r(3000), r(5000, 4), r(6000)];
  // audio began at 1000; paused from 2500 to 4500
  const s = toSamples(readings, 1000, [[2500, 4500]]);
  assert.deepStrictEqual(s.map((x) => x.ms), [2000 - 1000 - APP_LAG_MS, 5000 - 1000 - 2000 - APP_LAG_MS, 6000 - 1000 - 2000 - APP_LAG_MS]);
  // the most people seen in the last minute travels with each reading
  assert.deepStrictEqual(s.map((x) => x.most), [2, 4, 4]);
  assert.ok(!('ok' in s[0]));
});

function fakeSpawn() {
  const proc = new EventEmitter();
  proc.stdout = new EventEmitter();
  proc.stdout.setEncoding = () => {};
  let ended = false;
  proc.stdin = { end: () => { ended = true; } };
  proc.kill = () => {};
  const spawn = (cmd, args) => { spawn.args = [cmd, ...args]; return proc; };
  return { spawn, proc, ended: () => ended };
}

test('a session keeps readings and writes them beside the note in audio time', () => {
  const { spawn, proc, ended } = fakeSpawn();
  let clock = 10_000;
  const logs = [];
  const s = createCallNamesSession({ spawn, helperPath: '/x/steno-callwatch', readCall, myNames: ['Me Myself', ''], log: (l) => logs.push(l), now: () => clock, existsSync: () => true });
  assert.deepStrictEqual(spawn.args, ['/x/steno-callwatch', '400']);
  s.markAudioStart();
  // split across chunks, as a pipe delivers it
  const line = zoomLine(12_000, ['Ana Ruiz', 'Me Myself'], 'Ana Ruiz') + '\n';
  proc.stdout.emit('data', line.slice(0, 20));
  proc.stdout.emit('data', line.slice(20) + '{"t":13000,"error":"no-call-window (x)"}\n');
  let written;
  const file = s.write('/out', '/rec/sysaudio-1-Sync.webm', (p, body) => { written = { p, body: JSON.parse(body) }; });
  assert.ok(ended());
  assert.strictEqual(file, '/out/sysaudio-1-Sync_call_names.json');
  assert.strictEqual(written.p, file);
  assert.deepStrictEqual(written.body.my_names, ['Me Myself']);
  assert.deepStrictEqual(written.body.samples, [
    { ms: 2000 - APP_LAG_MS, speaking: ['Ana Ruiz'], participants: ['Ana Ruiz', 'Me Myself'], me: null, most: 2 },
    { ms: 3000 - APP_LAG_MS, speaking: [], participants: [], me: null, most: 2, ok: false },
  ]);
  // the log says why nothing was read, never a name
  assert.ok(logs.some((l) => l === '[call-names] no-call-window'));
  assert.ok(!logs.join('\n').includes('Ana'));
});

test('no file when the app was never read, and no session without the helper', () => {
  const { spawn, proc } = fakeSpawn();
  const s = createCallNamesSession({ spawn, helperPath: '/x/h', readCall, log: () => {}, existsSync: () => true });
  s.markAudioStart();
  proc.stdout.emit('data', '{"t":1,"error":"not-trusted"}\n');
  assert.strictEqual(s.write('/out', '/rec/a.webm', () => assert.fail('wrote')), null);
  assert.strictEqual(createCallNamesSession({ spawn, helperPath: '/missing', readCall, log: () => {}, existsSync: () => false }), null);
});

test('sidecar path follows the audio stem', () => {
  assert.strictEqual(sidecarPath('/o', '/r/sysaudio-9-Note.webm'), '/o/sysaudio-9-Note_call_names.json');
});
