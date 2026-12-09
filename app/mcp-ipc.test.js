'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { registerMcpIpc, clientConfig } = require('./mcp-ipc');

function harness(stdout = '{"success": true, "enabled": true, "allow_changes": false}') {
  const handlers = {};
  const calls = [];
  registerMcpIpc({
    ipcMain: { handle: (ch, fn) => { handlers[ch] = fn; } },
    runPythonScript: async (_s, args) => { calls.push(args); return stdout; },
    getBackendPath: () => '/Applications/StenoAI.app/Contents/Resources/stenoai/stenoai',
  });
  return { handlers, calls };
}

test('client config points the AI app at this backend', async () => {
  const { handlers } = harness();
  const res = await handlers['mcp-client-config']();
  assert.deepStrictEqual(JSON.parse(res.json), clientConfig('/Applications/StenoAI.app/Contents/Resources/stenoai/stenoai'));
  assert.deepStrictEqual(res.args, ['mcp']);
});

test('set passes only booleans through', async () => {
  const { handlers, calls } = harness();
  await handlers['mcp-set-settings'](null, { enabled: true, allowChanges: 'yes' });
  assert.deepStrictEqual(calls[0], ['set-mcp-settings', '--enabled', 'true']);
  assert.strictEqual((await handlers['mcp-set-settings'](null, {})).success, false);
  assert.strictEqual(calls.length, 1);
});

test('get reads the last JSON line', async () => {
  const { handlers } = harness('noise\n{"success": true, "enabled": false, "allow_changes": false}\n');
  assert.deepStrictEqual(await handlers['mcp-get-settings'](), { success: true, enabled: false, allow_changes: false });
});
