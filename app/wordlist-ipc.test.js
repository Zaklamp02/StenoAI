'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { registerWordlistIpc, normalizeEntries, parseWordlist, serializeWordlist } = require('./wordlist-ipc');

function harness() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wordlist-'));
  const handlers = {};
  registerWordlistIpc({ ipcMain: { handle: (ch, fn) => { handlers[ch] = fn; } }, getUserDataDir: () => dir });
  return { dir, handlers, file: path.join(dir, 'wordlist.txt') };
}

test('a missing file is an empty list, not an error', async () => {
  const { handlers } = harness();
  assert.deepStrictEqual(await handlers['wordlist-get']({}), { success: true, entries: [] });
});

test('parses word: note lines, bare words, comments and notes with colons', () => {
  const text = '﻿# c\nDesch: Desch Plantpak, heard as "Dash"\n\nRAGAS\nWeave: platform: heard as Beef\n';
  assert.deepStrictEqual(parseWordlist(text), [
    { word: 'Desch', note: 'Desch Plantpak, heard as "Dash"' },
    { word: 'RAGAS', note: '' },
    { word: 'Weave', note: 'platform: heard as Beef' },
  ]);
});

test('normalizing drops empties and case-insensitive duplicates, and strips colons from words', () => {
  assert.deepStrictEqual(
    normalizeEntries([{ word: ' Desch ', note: 'a' }, { word: 'desch', note: 'b' }, { word: '', note: 'x' }, { word: 'A:B', note: '' }, null]),
    [{ word: 'Desch', note: 'a' }, { word: 'A B', note: '' }],
  );
});

test('set writes the file the backend reads, and get reads it back', async () => {
  const { handlers, file } = harness();
  const saved = await handlers['wordlist-set']({}, [{ word: 'De Heus', note: 'client, heard as "de hose"' }, { word: 'RAGAS', note: '' }]);
  assert.strictEqual(saved.success, true);
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /^De Heus: client, heard as "de hose"$/m);
  assert.match(text, /^RAGAS$/m);
  assert.deepStrictEqual((await handlers['wordlist-get']({})).entries, saved.entries);
  assert.deepStrictEqual(parseWordlist(serializeWordlist(saved.entries)), saved.entries);
});

test('an empty list is saved as an empty file body', async () => {
  const { handlers, file } = harness();
  await handlers['wordlist-set']({}, []);
  assert.deepStrictEqual(parseWordlist(fs.readFileSync(file, 'utf8')), []);
});
