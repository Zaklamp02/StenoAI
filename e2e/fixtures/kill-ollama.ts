import { execFileSync, execSync } from 'child_process';
import { DEFAULT_OLLAMA_PORT, parseOllamaPortOverride } from '../../app/ollama-port';

/**
 * The port the app, the mock Ollama and any bundled `ollama serve` use in this
 * run: 11434, or the STENOAI_OLLAMA_PORT override (app/ollama-port.js).
 */
export function e2eOllamaPort(): number {
  return isolatedOllamaPort() ?? DEFAULT_OLLAMA_PORT;
}

function isolatedOllamaPort(): number | null {
  return parseOllamaPortOverride(process.env.STENOAI_OLLAMA_PORT);
}

/**
 * Kill any stray Ollama so a test's mock can own the port the app probes (it
 * hits /api/tags and skips its own `ollama serve` on a 200). No-ops when
 * nothing matches.
 *
 * Two modes:
 *  - Default (hosted CI runners, dev machines): `pkill -f ollama`, or on
 *    Windows (no pkill) kill by image name. The spec has no PID; app/main.js
 *    killProcessTree kills a known PID + tree instead.
 *  - Isolated (STENOAI_OLLAMA_PORT set, as on the self-hosted macOS runner):
 *    the machine is shared with the maintainer's own Ollama on 11434, so never
 *    kill by name. Only a process named `ollama`, owned by this user, and
 *    listening on the isolated port is killed - i.e. a bundled server a
 *    previous test left behind. The mock itself lives in this Node process,
 *    which the name filter excludes.
 */
export function killOllama(): void {
  const isolated = isolatedOllamaPort();
  if (isolated !== null && process.platform !== 'win32') {
    killIsolatedOllama(isolated);
    return;
  }
  const cmd =
    process.platform === 'win32' ? 'taskkill /F /IM ollama.exe' : 'pkill -f ollama';
  try {
    execSync(cmd, { stdio: 'ignore' });
  } catch {
    /* nothing matched — fine */
  }
}

function killIsolatedOllama(port: number): void {
  const uid = process.getuid?.();
  if (uid === undefined) return;
  let out = '';
  try {
    // -a ANDs the filters: this uid, command `ollama`, a TCP listener on port.
    out = execFileSync(
      'lsof',
      ['-nP', '-a', '-u', String(uid), '-c', 'ollama', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
  } catch {
    return; // lsof exits 1 when nothing matches
  }
  for (const line of out.split('\n')) {
    const pid = Number(line.trim());
    if (!Number.isInteger(pid) || pid <= 1 || pid === process.pid) continue;
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      /* already gone */
    }
  }
}
