'use strict';

/**
 * AI app access over MCP (Settings -> Integrations -> AI apps). The server is
 * the backend's own `mcp` command (src/mcp_server.py), which an AI app such as
 * Claude starts over stdio; Steno itself runs nothing and opens no port. This
 * module reads/writes the two switches and hands the renderer the config
 * snippet that points an AI app at this install's backend.
 */

function lastJson(stdout) {
  const lines = String(stdout || '').trim().split(/\r?\n/).reverse();
  for (const line of lines) {
    const s = line.trim();
    if (!s.startsWith('{')) continue;
    try {
      return JSON.parse(s);
    } catch {
      // keep looking
    }
  }
  return null;
}

function clientConfig(backendPath) {
  return { mcpServers: { steno: { command: backendPath, args: ['mcp'] } } };
}

function registerMcpIpc({ ipcMain, runPythonScript, getBackendPath }) {
  ipcMain.handle('mcp-get-settings', async () => {
    try {
      return lastJson(await runPythonScript('simple_recorder.py', ['get-mcp-settings'], true))
        || { success: false, error: 'No answer from the backend.' };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('mcp-set-settings', async (_event, patch) => {
    const args = ['set-mcp-settings'];
    if (patch && typeof patch.enabled === 'boolean') args.push('--enabled', patch.enabled ? 'true' : 'false');
    if (patch && typeof patch.allowChanges === 'boolean') args.push('--allow-changes', patch.allowChanges ? 'true' : 'false');
    if (args.length === 1) return { success: false, error: 'Nothing to change.' };
    try {
      return lastJson(await runPythonScript('simple_recorder.py', args, true))
        || { success: false, error: 'No answer from the backend.' };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('mcp-client-config', async () => {
    const command = getBackendPath();
    return { success: true, command, args: ['mcp'], json: JSON.stringify(clientConfig(command), null, 2) };
  });
}

module.exports = { registerMcpIpc, clientConfig, lastJson };
