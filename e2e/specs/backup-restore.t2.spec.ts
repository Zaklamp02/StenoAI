import { test, expect } from '../fixtures/electron';
import { writeMeetingMarkdown } from '../fixtures/user-config';
import { existsSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';

/**
 * T2 — backup and restore (Settings -> Advanced). STENOAI_E2E_BACKUP_PATH stands
 * in for the save/open dialogs. Backs up through the real backend, then
 * restores into the same install after a note was deleted and another edited:
 * the deleted note comes back, the edited one is left alone, the folder comes
 * back, and the UI reports it. Model-free.
 */

type StenoWindow = Window & {
  stenoai: {
    folders: {
      create: (name: string) => Promise<{ success: boolean; folder?: { id: string } }>;
      delete: (id: string) => Promise<{ success: boolean }>;
      list: () => Promise<{ folders: Array<{ id: string; name: string }> }>;
    };
    backup: {
      estimate: () => Promise<{ success: boolean; notes?: number }>;
      exportTo: (r: boolean) => Promise<{ success: boolean; path?: string; error?: string }>;
      restore: () => Promise<{ success: boolean; notes_added?: number; files_skipped?: number; folders_added?: number; error?: string }>;
    };
  };
};

test('back up to one zip, restore adds back what is missing and leaves the rest', async ({
  launchApp,
  userDataDir,
}) => {
  const zipPath = path.join(mkdtempSync(path.join(os.tmpdir(), 'steno-backup-')), 'steno.zip');
  const keep = writeMeetingMarkdown(userDataDir, 'keep_me', {
    name: 'Kept note',
    summaryMarkdown: '## Overview\n\nOriginal text.',
    transcript: '[00:00] [You] hello',
  });
  const lost = writeMeetingMarkdown(userDataDir, 'lose_me', {
    name: 'Lost note',
    summaryMarkdown: '## Overview\n\nThis one gets deleted.',
    transcript: '[00:00] [You] bye',
  });
  const { page } = await launchApp({ env: { STENOAI_E2E_BACKUP_PATH: zipPath } });

  const folder = await page.evaluate(() => (window as StenoWindow).stenoai.folders.create('Clients'));
  expect(folder.success).toBe(true);
  const estimate = await page.evaluate(() => (window as StenoWindow).stenoai.backup.estimate());
  expect(estimate).toMatchObject({ success: true, notes: 2 });

  // Back up from the Settings UI.
  // Keep the one-time What's new dialog off the settings page.
  await page.evaluate(() => localStorage.setItem('steno-last-seen-release', '9999.0.0'));
  await page.reload();
  await page.locator('[data-app-ready]').waitFor();
  await page.evaluate(() => { window.location.hash = '#/settings?tab=advanced'; });
  await page.getByTestId('backup-export').click();
  await expect(page.getByText(`Saved to ${zipPath}`)).toBeVisible();
  expect(existsSync(zipPath)).toBe(true);

  // Lose a note and a folder, edit the other note.
  unlinkSync(lost);
  writeFileSync(keep, readFileSync(keep, 'utf8').replace('Original text.', 'Edited after the backup.'));
  await page.evaluate((id) => (window as StenoWindow).stenoai.folders.delete(id), folder.folder!.id);

  const restored = await page.evaluate(() => (window as StenoWindow).stenoai.backup.restore());
  expect(restored).toMatchObject({ success: true, notes_added: 1, folders_added: 1 });
  expect(restored.files_skipped).toBeGreaterThan(0);
  expect(readFileSync(lost, 'utf8')).toContain('This one gets deleted.');
  expect(readFileSync(keep, 'utf8')).toContain('Edited after the backup.');
  const folders = await page.evaluate(() => (window as StenoWindow).stenoai.folders.list());
  expect(folders.folders.map((f) => f.name)).toContain('Clients');

  // Restoring again adds nothing, and the UI says so.
  await page.getByTestId('backup-restore').click();
  await expect(page.getByText('Everything in this backup is already here.')).toBeVisible();

  // A zip that is not a Steno backup is refused.
  writeFileSync(zipPath, 'not a zip');
  const refused = await page.evaluate(() => (window as StenoWindow).stenoai.backup.restore());
  expect(refused.success).toBe(false);
});
