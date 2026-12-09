'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { registerCallNamesIpc, ACCESSIBILITY_PANE } = require('./call-names-ipc');

function setup({ platform = 'darwin', trusted = false, helper = true, isE2E = false } = {}) {
  const handlers = {}, calls = [], prompts = [], opened = [];
  let enabled = false;
  registerCallNamesIpc({
    ipcMain: { handle: (name, fn) => { handlers[name] = fn; } },
    runPythonScript: async (_s, args) => {
      calls.push(args);
      if (args[0] === 'set-call-names') { enabled = args[1] === 'true'; return JSON.stringify({ success: true, enabled }); }
      return `log line\n${JSON.stringify({ success: true, enabled })}`;
    },
    systemPreferences: { isTrustedAccessibilityClient: (prompt) => { prompts.push(prompt); return trusted; } },
    shell: { openExternal: async (u) => { opened.push(u); } },
    platform, helperAvailable: () => helper, isE2E,
  });
  return { handlers, calls, prompts, opened };
}

test('get reports the setting, whether it can run here, and the permission', async () => {
  const { handlers, prompts } = setup();
  assert.deepStrictEqual(await handlers['call-names-get'](), { success: true, enabled: false, available: true, trusted: false });
  assert.deepStrictEqual(prompts, [false]);
});

test('turning it on saves it and asks macOS for Accessibility; off never asks', async () => {
  const { handlers, calls, prompts } = setup();
  const on = await handlers['call-names-set']({}, true);
  assert.deepStrictEqual(on, { success: true, enabled: true, available: true, trusted: false });
  assert.deepStrictEqual(calls.at(-1), ['set-call-names', 'true']);
  assert.deepStrictEqual(prompts, [true]);
  await handlers['call-names-set']({}, false);
  assert.deepStrictEqual(prompts, [true, false]);
});

test('bad input and unsupported computers are refused', async () => {
  const { handlers, calls } = setup({ platform: 'win32' });
  assert.strictEqual((await handlers['call-names-set']({}, 'yes')).success, false);
  assert.strictEqual((await handlers['call-names-set']({}, true)).success, false);
  assert.strictEqual(calls.length, 0);
  assert.strictEqual((await handlers['call-names-get']()).available, false);
  assert.strictEqual((await handlers['call-names-open-accessibility']()).success, false);
});

test('e2e never prompts, and opens the Accessibility pane on request', async () => {
  const { handlers, prompts } = setup({ isE2E: true, platform: 'linux' });
  assert.strictEqual((await handlers['call-names-set']({}, true)).trusted, true);
  assert.deepStrictEqual(prompts, []);
  const mac = setup();
  await mac.handlers['call-names-open-accessibility']();
  assert.deepStrictEqual(mac.opened, [ACCESSIBILITY_PANE]);
});
