'use strict';

/**
 * Word list IPC: the user's list of words speech recognition gets wrong, kept
 * as a plain text file (`wordlist.txt`) in the user data directory. The Python
 * backend reads the same file (src/wordlist.py) and feeds it to the speech
 * engine (words only, for engines that accept a prompt) and to the summary
 * model (words with their notes).
 *
 * File format, one entry per line: `Word: note` (the note is optional); lines
 * starting with `#` and blank lines are ignored. The parsing rules mirror
 * src/wordlist.py, so the page and the backend always agree.
 */

const fs = require('fs');
const path = require('path');

const WORDLIST_FILENAME = 'wordlist.txt';
const MAX_ENTRIES = 200;
const MAX_WORD_CHARS = 80;
const MAX_NOTE_CHARS = 200;

const HEADER = [
  '# StenoAI word list, edited on the Wordlist page.',
  '# One per line: "Word: note". The note is optional.',
  '# The word goes to the speech engine (engines that take a prompt) and, with its note, to the summary model.',
  '# Words listed first win when a prompt is full.',
].join('\n');

const squash = (value) => String(value ?? '').split(/\s+/).filter(Boolean).join(' ');

/** Clean, dedupe (first spelling wins, case-insensitive) and cap a list of
 *  `{ word, note }`. A colon inside a word would end it early on re-read. */
function normalizeEntries(entries) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(entries) ? entries : []) {
    if (!raw || typeof raw !== 'object') continue;
    const word = squash(String(raw.word ?? '').replace(/:/g, ' ')).slice(0, MAX_WORD_CHARS).trim();
    const note = squash(raw.note).slice(0, MAX_NOTE_CHARS).trim();
    if (!word) continue;
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ word, note });
    if (out.length >= MAX_ENTRIES) break;
  }
  return out;
}

function parseWordlist(text) {
  const entries = [];
  for (const rawLine of String(text ?? '').replace(/^﻿/, '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const at = line.indexOf(':');
    entries.push(at === -1 ? { word: line, note: '' } : { word: line.slice(0, at), note: line.slice(at + 1) });
  }
  return normalizeEntries(entries);
}

function serializeWordlist(entries) {
  const lines = normalizeEntries(entries).map((e) => (e.note ? `${e.word}: ${e.note}` : e.word));
  return `${HEADER}\n\n${lines.join('\n')}${lines.length ? '\n' : ''}`;
}

function registerWordlistIpc({ ipcMain, getUserDataDir }) {
  const filePath = () => path.join(getUserDataDir(), WORDLIST_FILENAME);

  ipcMain.handle('wordlist-get', async () => {
    try {
      return { success: true, entries: parseWordlist(await fs.promises.readFile(filePath(), 'utf8')) };
    } catch (error) {
      if (error && error.code === 'ENOENT') return { success: true, entries: [] };
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('wordlist-set', async (_event, entries) => {
    try {
      const target = filePath();
      const cleaned = normalizeEntries(entries);
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      // Write beside the file and rename, so a crash never leaves half a list.
      const tmp = `${target}.${process.pid}.tmp`;
      await fs.promises.writeFile(tmp, serializeWordlist(cleaned), 'utf8');
      await fs.promises.rename(tmp, target);
      return { success: true, entries: cleaned };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });
}

module.exports = {
  registerWordlistIpc,
  normalizeEntries,
  parseWordlist,
  serializeWordlist,
  WORDLIST_FILENAME,
};
