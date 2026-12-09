import { test, expect } from '../fixtures/electron';
import { writeMeetingMarkdown, readUserConfig } from '../fixtures/user-config';
import { spawn } from 'child_process';

/**
 * T2 — AI app access over MCP (Settings -> Integrations -> AI apps). Turns the
 * switches on through the real Settings UI, then starts the backend's `mcp`
 * command exactly as the copied setup tells an AI app to (command + args from
 * the bridge) and speaks MCP to it over stdio: the seeded note is listed and
 * readable, a change is refused until its own switch is on, and turning access
 * off refuses at once without restarting the server. Model-free.
 */

type Bridge = {
  mcp: {
    clientConfig: () => Promise<{ success: boolean; command: string; args: string[] }>;
    setSettings: (p: { enabled?: boolean; allowChanges?: boolean }) => Promise<{ success: boolean }>;
  };
};
type Reply = { id: number; result?: { isError?: boolean; content?: Array<{ text: string }>; tools?: Array<{ name: string }> } };

function mcpSession(command: string, args: string[], userDataDir: string) {
  const child = spawn(command, args, { env: { ...process.env, STENOAI_USER_DATA_DIR: userDataDir }, stdio: ['pipe', 'pipe', 'ignore'] });
  let buffer = '';
  const waiting = new Map<number, (r: Reply) => void>();
  child.stdout.on('data', (chunk) => {
    buffer += chunk.toString();
    let nl;
    while ((nl = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      const msg = JSON.parse(line) as Reply; // stdout must carry protocol messages only
      waiting.get(msg.id)?.(msg);
    }
  });
  let next = 1;
  const request = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<Reply>((resolve) => {
      const id = next++;
      waiting.set(id, resolve);
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  const call = async (name: string, args: Record<string, unknown> = {}) =>
    (await request('tools/call', { name, arguments: args })).result!;
  return { child, request, call };
}

test('an AI app can read notes over MCP only while Settings allows it', async ({ launchApp, userDataDir }) => {
  writeMeetingMarkdown(userDataDir, 'mcp_note', {
    name: 'Roadmap with Desch',
    summaryMarkdown: '## Overview\n\nWe agreed the roadmap.',
    transcript: '[00:00] [You] The roadmap for Desch looks good.',
  });
  const { page } = await launchApp();
  await page.evaluate(() => localStorage.setItem('steno-last-seen-release', '9999.0.0'));
  await page.reload();
  await page.locator('[data-app-ready]').waitFor();

  // Off by default; turn it on from Settings.
  await page.evaluate(() => { window.location.hash = '#/settings?tab=integrations'; });
  const readSwitch = page.getByTestId('mcp-enabled');
  await expect(readSwitch).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('mcp-allow-changes')).toBeDisabled();
  await readSwitch.click();
  await expect.poll(() => readUserConfig(userDataDir).mcp_enabled).toBe(true);
  await expect(page.getByTestId('mcp-copy-config')).toBeVisible();

  const cfg = await page.evaluate(() => (window as unknown as { stenoai: Bridge }).stenoai.mcp.clientConfig());
  expect(cfg.args).toEqual(['mcp']);
  const mcp = mcpSession(cfg.command, cfg.args, userDataDir);
  try {
    const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } });
    expect(init.result).toBeTruthy();

    const listed = await mcp.call('list_notes');
    expect(listed.isError).toBe(false);
    expect(listed.content![0].text).toContain('Roadmap with Desch');
    const read = await mcp.call('get_note', { id: 'mcp_note', part: 'transcript' });
    expect(read.content![0].text).toContain('The roadmap for Desch looks good.');

    // Changes need their own switch.
    const tools = (await mcp.request('tools/list')).result!.tools!.map((t) => t.name);
    expect(tools).not.toContain('rename_note');
    expect((await mcp.call('rename_note', { id: 'mcp_note', title: 'X' })).isError).toBe(true);
    await page.getByTestId('mcp-allow-changes').click();
    await expect.poll(() => readUserConfig(userDataDir).mcp_allow_changes).toBe(true);
    const renamed = await mcp.call('rename_note', { id: 'mcp_note', title: 'Roadmap, final' });
    expect(renamed.isError).toBe(false);

    // Off again: refused at once, same server process.
    await readSwitch.click();
    await expect.poll(() => readUserConfig(userDataDir).mcp_enabled).toBe(false);
    const refused = await mcp.call('list_notes');
    expect(refused.isError).toBe(true);
    expect(refused.content![0].text).not.toContain('Roadmap');
  } finally {
    mcp.child.kill();
  }
});
