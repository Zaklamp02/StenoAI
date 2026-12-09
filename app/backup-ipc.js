'use strict';

/**
 * Backup + restore IPC (Settings -> Advanced). The work happens in the backend
 * (`backup-export` / `backup-import`, src/backup.py); this module owns the native
 * file dialogs and keeps one backup or restore running at a time.
 *
 * STENOAI_E2E_BACKUP_PATH stands in for the dialogs under e2e only, like
 * STENOAI_E2E_EXPORT_PATH does for transcript export, so a T2 spec can drive
 * both directions hermetically.
 */

const path = require('path');

const CANCELED = 'canceled';

function lastJson(stdout) {
  const lines = String(stdout || '').trim().split(/\r?\n/).reverse();
  for (const line of lines) {
    const s = line.trim();
    if (s.startsWith('{')) {
      try {
        return JSON.parse(s);
      } catch {
        // keep looking
      }
    }
  }
  return null;
}

function backupFileName(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `Steno backup ${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.zip`;
}

function registerBackupIpc({ ipcMain, runPythonScript, dialog, getMainWindow, getAppVersion, isE2E, env = process.env }) {
  let busy = false;
  const seam = () => (isE2E ? env.STENOAI_E2E_BACKUP_PATH : undefined);

  async function run(args) {
    const parsed = lastJson(await runPythonScript('simple_recorder.py', args, true));
    return parsed || { success: false, error: 'The backup step returned no result.' };
  }

  async function exclusive(fn) {
    if (busy) return { success: false, error: 'A backup or restore is already running.', error_code: 'busy' };
    busy = true;
    try {
      return await fn();
    } catch (error) {
      return { success: false, error: error && error.message ? error.message : String(error) };
    } finally {
      busy = false;
    }
  }

  ipcMain.handle('backup-estimate', async () => {
    try {
      return await run(['backup-estimate']);
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('backup-export', async (_event, includeRecordings) =>
    exclusive(async () => {
      let dest = seam();
      if (!dest) {
        const result = await dialog.showSaveDialog(getMainWindow(), {
          defaultPath: backupFileName(),
          filters: [{ name: 'Steno backup', extensions: ['zip'] }],
        });
        if (result.canceled || !result.filePath) return { success: false, error: CANCELED, error_code: CANCELED };
        dest = result.filePath;
      }
      if (path.extname(dest).toLowerCase() !== '.zip') dest = `${dest}.zip`;
      const args = ['backup-export', dest, '--app-version', String(getAppVersion() || '')];
      if (includeRecordings === false) args.push('--no-recordings');
      const res = await run(args);
      return res.success ? { ...res, path: dest } : res;
    }),
  );

  ipcMain.handle('backup-import', async () =>
    exclusive(async () => {
      let src = seam();
      if (!src) {
        const result = await dialog.showOpenDialog(getMainWindow(), {
          properties: ['openFile'],
          filters: [{ name: 'Steno backup', extensions: ['zip'] }],
        });
        if (result.canceled || !result.filePaths || !result.filePaths[0]) {
          return { success: false, error: CANCELED, error_code: CANCELED };
        }
        src = result.filePaths[0];
      }
      return run(['backup-import', src]);
    }),
  );
}

module.exports = { registerBackupIpc, lastJson, backupFileName };
