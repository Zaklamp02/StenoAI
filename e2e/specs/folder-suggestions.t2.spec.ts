import { test, expect } from '../fixtures/electron';
import { writeMeetingMarkdown } from '../fixtures/user-config';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';

/**
 * T2 — folder suggestions after a summary. The backend keeps the summary
 * model's pick in `<stem>_folder_suggestion.json` (src/folder_suggestions.py,
 * unit-tested with a stub model); this spec seeds that file and drives the
 * real app: the bridge reads it, the note offers "Move to <folder>?", a click
 * files the note (the summary's frontmatter) and deletes the suggestion, the ×
 * deletes it without filing, and a path outside output/ is refused. Model-free.
 */

type Suggestion = { folderId: string; folderName: string } | null;
type StenoWindow = Window & {
  stenoai: {
    folders: {
      create: (name: string) => Promise<{ success: boolean; folder?: { id: string } }>;
      suggestion: (f: string) => Promise<{ success: boolean; suggestion?: Suggestion; error?: string }>;
      dismissSuggestion: (f: string) => Promise<{ success: boolean }>;
    };
  };
};

function seedNote(userDataDir: string, stem: string, folderId: string) {
  const summaryFile = writeMeetingMarkdown(userDataDir, stem, {
    name: `Budget review ${stem}`,
    summaryMarkdown: '## Overview\n\nWe reviewed the Q3 budget.',
    transcript: '[00:00] [You] Let us review the budget.',
  });
  const sidecar = path.join(path.dirname(summaryFile), `${stem}_folder_suggestion.json`);
  writeFileSync(sidecar, JSON.stringify({ folder_id: folderId, folder_name: 'Finance' }));
  return { summaryFile, sidecar };
}

test('a suggested folder is offered, filed on click, and dismissed with the ×', async ({
  launchApp,
  userDataDir,
}) => {
  const { page } = await launchApp();
  const created = await page.evaluate(() => (window as StenoWindow).stenoai.folders.create('Finance'));
  expect(created.success).toBe(true);
  const folderId = created.folder!.id;
  // Reload so the UI's folder list has Finance (the bridge call bypasses the
  // renderer's cache), and keep the one-time What's new dialog off the note.
  await page.evaluate(() => localStorage.setItem('steno-last-seen-release', '9999.0.0'));
  await page.reload();
  await page.locator('[data-app-ready]').waitFor();

  const a = seedNote(userDataDir, 'suggest_a', folderId);
  const b = seedNote(userDataDir, 'suggest_b', folderId);

  // The bridge reads the suggestion; a path outside output/ is refused.
  const got = await page.evaluate((f) => (window as StenoWindow).stenoai.folders.suggestion(f), a.summaryFile);
  expect(got).toEqual({ success: true, suggestion: { folderId, folderName: 'Finance' } });
  const outside = await page.evaluate(
    (f) => (window as StenoWindow).stenoai.folders.suggestion(f),
    path.join(userDataDir, 'config.json'),
  );
  expect(outside.success).toBe(false);

  // Accept: the note is filed and the suggestion is gone.
  await page.evaluate((f) => { window.location.hash = `#/meetings/${encodeURIComponent(f)}`; }, a.summaryFile);
  const chip = page.getByRole('button', { name: 'Move to Finance?' });
  await expect(chip).toBeVisible();
  await chip.click();
  await expect.poll(() => readFileSync(a.summaryFile, 'utf8')).toContain(folderId);
  await expect.poll(() => existsSync(a.sidecar)).toBe(false);
  await expect(chip).toBeHidden();

  // Dismiss: the suggestion is gone and the note stays unfiled.
  await page.evaluate((f) => { window.location.hash = `#/meetings/${encodeURIComponent(f)}`; }, b.summaryFile);
  await expect(page.getByRole('button', { name: 'Move to Finance?' })).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss folder suggestion' }).click();
  await expect.poll(() => existsSync(b.sidecar)).toBe(false);
  await expect(page.getByRole('button', { name: 'Move to Finance?' })).toBeHidden();
  expect(readFileSync(b.summaryFile, 'utf8')).not.toContain(folderId);
});
