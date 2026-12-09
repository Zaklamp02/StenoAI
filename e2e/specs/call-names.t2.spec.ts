import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test, expect } from '../fixtures/electron';
import { enableDeterministicRecording } from '../fixtures/user-config';

/**
 * T2 - speaker names from the call app (Settings -> AI -> Speakers, macOS).
 * The setting round-trips through config.json; with it on, a recording runs
 * the call-watch helper (here e2e/fixtures/callwatch-fixture.js, a Zoom call
 * with Ana Ruiz talking) and, when its audio file closes, writes
 * <stem>_call_names.json beside the note in audio time for
 * src/call_names.py. Model-free; the naming itself is unit-tested in
 * tests/test_call_names.py.
 */

const FIXTURE = path.join(__dirname, '..', 'fixtures', 'callwatch-fixture.js');

type CallNames = { success: boolean; enabled?: boolean; available?: boolean; trusted?: boolean; error?: string };
type StenoWindow = Window & {
  stenoai: {
    callNames: { get: () => Promise<CallNames>; set: (on: unknown) => Promise<CallNames> };
    recording: {
      start: (name?: string) => Promise<{ success: boolean; error?: string }>;
      stop: () => Promise<{ success: boolean }>;
      getSystemAudioSupport: () => Promise<{ supported?: boolean }>;
    };
  };
};

const config = (dir: string) => JSON.parse(readFileSync(path.join(dir, 'config.json'), 'utf8'));

function findFile(root: string, match: (name: string) => boolean): string | null {
  for (const entry of readdirSync(root)) {
    const p = path.join(root, entry);
    if (match(entry)) return p;
    let dir = false;
    try { dir = statSync(p).isDirectory(); } catch { /* a socket or dangling link */ }
    if (dir) {
      const found = findFile(p, match);
      if (found) return found;
    }
  }
  return null;
}

test('the setting round-trips and refuses anything but a boolean', async ({ launchApp, userDataDir }) => {
  const { page } = await launchApp({ env: { STENOAI_CALLWATCH_PATH: FIXTURE } });
  const before = await page.evaluate(() => (window as StenoWindow).stenoai.callNames.get());
  expect(before).toMatchObject({ success: true, enabled: false, available: true });

  const bad = await page.evaluate(() => (window as StenoWindow).stenoai.callNames.set('yes'));
  expect(bad.success).toBe(false);

  const on = await page.evaluate(() => (window as StenoWindow).stenoai.callNames.set(true));
  expect(on).toMatchObject({ success: true, enabled: true });
  expect(config(userDataDir).call_names_enabled).toBe(true);

  await page.evaluate(() => (window as StenoWindow).stenoai.callNames.set(false));
  expect(config(userDataDir).call_names_enabled).toBe(false);
});

test('a recording keeps who the call app showed talking beside its audio', async ({ launchApp, userDataDir }) => {
  test.skip(process.platform !== 'darwin', 'the call-watch helper is macOS-only');
  enableDeterministicRecording(userDataDir);
  const { page } = await launchApp({ fakeAudio: true, env: { STENOAI_CALLWATCH_PATH: FIXTURE } });
  const support = await page.evaluate(() => (window as StenoWindow).stenoai.recording.getSystemAudioSupport());
  test.skip(!support?.supported, 'system-audio path unsupported on this runner');

  await page.evaluate(() => (window as StenoWindow).stenoai.callNames.set(true));
  const started = await page.evaluate(() => (window as StenoWindow).stenoai.recording.start('Call names'));
  expect(started.success).toBe(true);
  // Readings count from when the renderer's capture opens its audio file;
  // after that, arriving every 200 ms, three seconds keeps several past the
  // app lag.
  await expect.poll(() => findFile(userDataDir, (n) => n.startsWith('sysaudio-')), { timeout: 15_000 }).not.toBeNull();
  await page.waitForTimeout(3000);
  await page.evaluate(() => (window as StenoWindow).stenoai.recording.stop());

  // The renderer's capture closes its audio file after the stop; the
  // readings are written beside the note as that file closes.
  let sidecar: string | null = null;
  await expect.poll(() => (sidecar = findFile(userDataDir, (n) => n.endsWith('_call_names.json'))), {
    timeout: 20_000,
  }).not.toBeNull();
  const stem = path.basename(sidecar!).replace(/_call_names\.json$/, '');
  expect(findFile(userDataDir, (n) => path.parse(n).name === stem && n.startsWith('sysaudio-'))).not.toBeNull();
  const body = JSON.parse(readFileSync(sidecar!, 'utf8'));
  expect(body.format).toBe(1);
  expect(body.samples.length).toBeGreaterThan(3);
  const last = body.samples.at(-1);
  expect(last.speaking).toEqual(['Ana Ruiz']);
  expect(last.participants).toEqual(['Ana Ruiz', 'E2E Me']);
  expect(last.me).toBe('E2E Me');
  // audio time: never negative, and in order
  expect(body.samples[0].ms).toBeGreaterThanOrEqual(0);
  for (let i = 1; i < body.samples.length; i++) expect(body.samples[i].ms).toBeGreaterThanOrEqual(body.samples[i - 1].ms);
});
