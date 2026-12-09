'use strict';
// Settings -> Transcribe -> "Names from the call app" (macOS). The setting
// lives in config.json (call_names_enabled, written by the Python CLI); the
// permission is macOS Accessibility, which StenoAI asks for when it is
// turned on and which the user grants in System Settings.

const ACCESSIBILITY_PANE = 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility';

function lastJson(stdout) {
  const lines = String(stdout || '').trim().split('\n').reverse();
  for (const line of lines) {
    try { return JSON.parse(line); } catch (_) { /* not JSON */ }
  }
  return null;
}

function registerCallNamesIpc({ ipcMain, runPythonScript, systemPreferences, shell, platform = process.platform, helperAvailable, isE2E = false }) {
  // In e2e the permission is never asked for: a dialog would hang the run.
  const trusted = (prompt) => {
    if (isE2E) return true;
    if (platform !== 'darwin' || !systemPreferences?.isTrustedAccessibilityClient) return false;
    try { return systemPreferences.isTrustedAccessibilityClient(Boolean(prompt)); } catch (_) { return false; }
  };
  const available = () => (platform === 'darwin' || isE2E) && helperAvailable();

  ipcMain.handle('call-names-get', async () => {
    try {
      const res = lastJson(await runPythonScript('simple_recorder.py', ['get-call-names'], true));
      return { success: true, enabled: res?.enabled === true, available: available(), trusted: trusted(false) };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('call-names-set', async (_e, enabled) => {
    if (typeof enabled !== 'boolean') return { success: false, error: 'enabled must be a boolean' };
    if (enabled && !available()) return { success: false, error: 'Not available on this computer' };
    try {
      const res = lastJson(await runPythonScript('simple_recorder.py', ['set-call-names', enabled ? 'true' : 'false'], true));
      if (!res?.success) return { success: false, error: res?.error || 'Failed to save setting' };
      // Turning it on asks macOS for Accessibility (its own prompt, once).
      return { success: true, enabled: res.enabled === true, available: available(), trusted: trusted(enabled) };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('call-names-open-accessibility', async () => {
    if (platform !== 'darwin') return { success: false, error: 'macOS only' };
    try {
      await shell.openExternal(ACCESSIBILITY_PANE);
      return { success: true };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });
}

module.exports = { registerCallNamesIpc, lastJson, ACCESSIBILITY_PANE };
