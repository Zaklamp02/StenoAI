import { existsSync, mkdirSync, readFileSync } from 'fs';
import path from 'path';
import { test, expect } from '../fixtures/electron';
import { startMockOllama } from '../fixtures/mock-ollama';
import { realUserDataDir, fileSig } from '../fixtures/real-user-data';
import { selectEngine, isEngineModelReady, E2E_ENGINE } from '../fixtures/engine';
import { killOllama } from '../fixtures/kill-ollama';
import { isSayAvailable, makeEchoStereoWav } from '../fixtures/say-stereo-wav';

/**
 * T2 @pipeline -- mic echo cancellation (src/echo_cancel.py). A call heard
 * without headphones: the other side's real synthesized speech is on the
 * system channel and leaks back into the mic, delayed and quieter, before the
 * user says their own sentence. Asserts the pipeline detected the echo and
 * cancelled it for transcription (`mic_echo_cancelled` in the meeting's
 * pipeline stats), that the user's own words still land under [You], and the
 * other side's under [Others] only. macOS-only (the `say` fixture); skips
 * loudly elsewhere or when the active engine's model isn't installed.
 */

type StenoWindow = Window & {
  stenoai: {
    recording: { processSystemAudio: (p: string, name: string) => Promise<{ success?: boolean }> };
  };
};

test('@pipeline the other side leaking into the mic is cancelled before transcription', async ({
  launchApp,
  userDataDir,
}) => {
  test.setTimeout(240_000);
  test.skip(process.platform !== 'darwin', 'the say TTS fixture is macOS-only');
  test.skip(!isSayAvailable(), 'macOS `say` TTS unavailable on this runner');

  killOllama();
  const ollama = await startMockOllama();
  const realDirBefore = fileSig(realUserDataDir());
  try {
    const recordingsDir = path.join(userDataDir, 'recordings');
    mkdirSync(recordingsDir, { recursive: true });
    const wavPath = path.join(recordingsDir, 'echo.wav');
    makeEchoStereoWav(wavPath, {
      systemSentences: [
        'The quarterly numbers came in above the forecast for every region.',
        'Marketing spent less than planned, so the budget has room for the pilot.',
        'We should decide on the launch date before the board meeting next week.',
        'Engineering says the migration finishes by the end of the month.',
        'Please send the updated roadmap to everyone after this call.',
      ],
      micSentence: 'Great, I will draft the announcement tomorrow morning.',
    });

    const { page } = await launchApp();
    await selectEngine(page);
    const modelReady = await isEngineModelReady(page);
    if (!modelReady) {
      // eslint-disable-next-line no-console
      console.warn(`[t2:@pipeline] SKIPPED: ${E2E_ENGINE} model not installed on this runner.`);
      test.info().annotations.push({ type: 'skip-reason', description: `${E2E_ENGINE} model not installed` });
    }
    test.skip(!modelReady, `${E2E_ENGINE} model not installed`);

    const queued = await page.evaluate(
      (p) => (window as StenoWindow).stenoai.recording.processSystemAudio(p, 'E2E Echo'),
      wavPath,
    );
    expect(queued?.success).toBe(true);

    const transcriptPath = path.join(userDataDir, 'transcripts', 'echo_transcript.txt');
    const statsPath = path.join(userDataDir, 'output', 'echo_pipeline.json');
    await expect
      .poll(() => existsSync(transcriptPath) && existsSync(statsPath), { timeout: 180_000, intervals: [1000] })
      .toBe(true);

    expect(JSON.parse(readFileSync(statsPath, 'utf8')).mic_echo_cancelled).toBe(true);

    const transcript = readFileSync(transcriptPath, 'utf8');
    const lines = transcript.split('\n');
    const own = lines.filter((l) => l.includes('[You]')).join(' ').toLowerCase();
    const others = lines.filter((l) => l.includes('[Others]')).join(' ').toLowerCase();
    expect(own).toContain('announcement');
    expect(others).toContain('budget');
    // The other side's words are theirs, not the user's.
    for (const word of ['quarterly', 'budget', 'migration', 'roadmap']) {
      expect(own).not.toContain(word);
    }

    expect(fileSig(realUserDataDir())).toBe(realDirBefore);
  } finally {
    await ollama.close();
  }
});
