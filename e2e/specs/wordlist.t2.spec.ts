import { test, expect } from '../fixtures/electron';
import { realUserDataDir, fileSig } from '../fixtures/real-user-data';
import { writeUserConfig, writeMeetingSummary } from '../fixtures/user-config';
import { startMockOllama } from '../fixtures/mock-ollama';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';

/**
 * T2 -- the word list. The Wordlist page saves through the preload bridge to
 * `wordlist.txt` in the user data dir, which the Python backend reads for the
 * speech prompt, the summary prompt and the transcript spelling pass. Asserts
 * the file on disk and that a re-summarise hands the words and notes to the
 * model (mock Ollama), along with the companies named by the calendar
 * attendees' work email addresses (mail providers left out). Model-free.
 */

type Entry = { word: string; note: string };
type StenoWindow = Window & {
  stenoai: {
    wordlist: {
      get: () => Promise<{ success: boolean; entries: Entry[] }>;
      set: (entries: Entry[]) => Promise<{ success: boolean; entries: Entry[] }>;
    };
    meetings: {
      reprocess: (f: string, regenTitle: boolean, name: string) => Promise<{ success: boolean }>;
    };
  };
};

const REPLY = ['## Summary', 'Desch Plantpak reviewed the PostHog setup.', '', '## Key Points', '- Setup reviewed', ''].join('\n');

test('the word list saves to disk, reads back, and reaches the summary prompt', async ({ launchApp, userDataDir }) => {
  const realDirBefore = fileSig(realUserDataDir());
  writeUserConfig(userDataDir, { ai_provider: 'local' });
  const summaryFile = writeMeetingSummary(userDataDir, 'wordlist', {
    name: 'Wordlist Meeting',
    summary: 'stale',
    transcript: 'We went over the post hog dashboards with Dash.',
  });
  writeFileSync(path.join(userDataDir, 'output', 'wordlist_calendar.json'), JSON.stringify({
    event: {
      title: 'Dashboard review',
      organizer: { name: 'Anna', email: 'anna@desch-plantpak.nl' },
      attendees: [
        { name: 'Piet', email: 'piet@youwe.nl', status: 'accepted' },
        { name: 'Sam', email: 'sam@gmail.com', status: 'accepted', self: true },
      ],
    },
  }));

  const ollama = await startMockOllama({ chatReply: REPLY });
  try {
    const { page } = await launchApp();

    const saved = await page.evaluate(
      (entries) => (window as StenoWindow).stenoai.wordlist.set(entries),
      [
        { word: 'Desch', note: 'client in Waalwijk, often heard as "Dash"' },
        { word: 'PostHog', note: '' },
        { word: 'desch', note: 'duplicate in another case is dropped' },
        { word: '  ', note: 'empty word is dropped' },
      ],
    );
    expect(saved.success).toBe(true);
    expect(saved.entries).toEqual([
      { word: 'Desch', note: 'client in Waalwijk, often heard as "Dash"' },
      { word: 'PostHog', note: '' },
    ]);

    const file = path.join(userDataDir, 'wordlist.txt');
    expect(existsSync(file)).toBe(true);
    const lines = readFileSync(file, 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
    expect(lines).toEqual(['Desch: client in Waalwijk, often heard as "Dash"', 'PostHog']);

    const read = await page.evaluate(() => (window as StenoWindow).stenoai.wordlist.get());
    expect(read.entries).toEqual(saved.entries);

    const res = await page.evaluate(
      (f) => (window as StenoWindow).stenoai.meetings.reprocess(f, false, 'Wordlist Meeting'),
      summaryFile,
    );
    expect(res.success).toBe(true);
    await expect.poll(() => ollama.lastChatPrompt() ?? '', { timeout: 30_000 }).toContain('Word list');
    const prompt = ollama.lastChatPrompt() ?? '';
    expect(prompt).toContain('- Desch: client in Waalwijk, often heard as "Dash"');
    expect(prompt).toContain('- PostHog');
    expect(prompt).toContain('Companies (from attendee email addresses): Desch-Plantpak, Youwe');
    expect(prompt).not.toContain('Gmail');

    expect(fileSig(realUserDataDir())).toBe(realDirBefore);
  } finally {
    await ollama.close();
  }
});
