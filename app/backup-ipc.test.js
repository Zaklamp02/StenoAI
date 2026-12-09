'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { registerBackupIpc, lastJson, backupFileName } = require('./backup-ipc');

function harness({ isE2E = false, env = {}, save = { canceled: true }, open = { canceled: true }, stdout = '{"success": true}' } = {}) {
  const handlers = {};
  const calls = [];
  registerBackupIpc({
    ipcMain: { handle: (ch, fn) => { handlers[ch] = fn; } },
    runPythonScript: async (_script, args) => { calls.push(args); return typeof stdout === 'function' ? stdout() : stdout; },
    dialog: { showSaveDialog: async () => save, showOpenDialog: async () => open },
    getMainWindow: () => null,
    getAppVersion: () => '2026.12.3',
    isE2E,
    env,
  });
  return { handlers, calls };
}

test('lastJson reads the result after progress lines', () => {
  assert.deepStrictEqual(lastJson('PROGRESS:1/2\nPROGRESS:2/2\n{"success": true, "notes_added": 3}\n'), { success: true, notes_added: 3 });
  assert.strictEqual(lastJson('no json'), null);
});

test('backup file name carries the date', () => {
  assert.strictEqual(backupFileName(new Date(2026, 11, 9)), 'Steno backup 2026-12-09.zip');
});

test('a canceled dialog runs nothing', async () => {
  const { handlers, calls } = harness();
  assert.strictEqual((await handlers['backup-export'](null, true)).error_code, 'canceled');
  assert.strictEqual((await handlers['backup-import'](null)).error_code, 'canceled');
  assert.deepStrictEqual(calls, []);
});

test('export adds .zip, passes the version and the recordings choice', async () => {
  const { handlers, calls } = harness({ save: { canceled: false, filePath: '/tmp/b' } });
  const res = await handlers['backup-export'](null, false);
  assert.strictEqual(res.path, '/tmp/b.zip');
  assert.deepStrictEqual(calls[0], ['backup-export', '/tmp/b.zip', '--app-version', '2026.12.3', '--no-recordings']);
});

test('the e2e seam is ignored outside e2e', async () => {
  const { handlers, calls } = harness({ env: { STENOAI_E2E_BACKUP_PATH: '/tmp/x.zip' } });
  assert.strictEqual((await handlers['backup-import'](null)).error_code, 'canceled');
  assert.deepStrictEqual(calls, []);
});

test('one backup or restore at a time', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const { handlers } = harness({ isE2E: true, env: { STENOAI_E2E_BACKUP_PATH: '/tmp/x.zip' }, stdout: () => gate });
  const first = handlers['backup-export'](null, true);
  const second = await handlers['backup-import'](null);
  assert.strictEqual(second.error_code, 'busy');
  release('{"success": true}');
  assert.strictEqual((await first).success, true);
});
