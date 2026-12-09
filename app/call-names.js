'use strict';
// Speaker names from the call app (macOS). While a meeting records with the
// setting on, the steno-callwatch helper (custom/callwatch-helper) copies the
// call app's window out of the accessibility tree about twice a second;
// call-names-parse.js reads who is in the call and who it marks as talking.
// The readings are kept in memory and, when the recording's audio file
// closes, written in audio time beside the note as <stem>_call_names.json.
// Python (src/call_names.py) names the other side's speakers from it.
//
// Nothing here changes the call app or leaves the computer, and nothing in
// it can stop a recording: every failure means no names, not no meeting.

const fs = require('fs');
const path = require('path');

const WATCH_EVERY_MS = 400;
// The call app shows a speaker a moment after their voice reaches us.
const APP_LAG_MS = 750;
// "most": the most people seen in the last minute. A stage showing two of a
// bigger call is no call of two (src/call_names.py's 1:1 rule).
const MOST_SPAN_MS = 60_000;
// An hour at 400 ms is 9,000 readings; a day-long recording stops keeping
// them rather than growing without bound.
const MAX_READINGS = 100_000;
const SIDECAR_SUFFIX = '_call_names.json';

function kindOf(appId) {
  if (appId === 'us.zoom.xos') return 'zoom';
  if (String(appId).startsWith('com.microsoft.teams')) return 'teams';
  if (appId === 'Cisco-Systems.Spark' || appId === 'com.cisco.webexmeetingsapp') return 'webex';
  return 'meet';
}

/** One helper line as a reading: {t, ok, speaking, participants, me}, or null. */
function readLine(line, readCall, myNames) {
  let msg;
  try { msg = JSON.parse(line); } catch (_) { return null; }
  if (!msg || typeof msg.t !== 'number') return null;
  if (msg.error || !Array.isArray(msg.windows)) {
    return { t: msg.t, ok: false, speaking: [], participants: [], me: null, error: String(msg.error || 'no-windows') };
  }
  try {
    const r = readCall(kindOf(msg.app), msg.windows, { myNames });
    return { t: msg.t, ok: true, speaking: r.speaking || [], participants: r.participants || [], me: r.me || null };
  } catch (_) {
    return { t: msg.t, ok: false, speaking: [], participants: [], me: null, error: 'parse' };
  }
}

/**
 * The readings in audio time. `originMs` is when the audio file began;
 * `pauses` are [startMs, endMs] wall-clock spans the recording skipped.
 */
function toSamples(readings, originMs, pauses, lagMs = APP_LAG_MS) {
  const spans = pauses.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const pausedBefore = (t) => spans.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, t) - Math.max(a, originMs)), 0);
  const inPause = (t) => spans.some(([a, b]) => t >= a && t < b);
  const out = [];
  const window = [];
  for (const r of readings) {
    if (r.t < originMs || inPause(r.t)) continue;
    while (window.length && window[0].t < r.t - MOST_SPAN_MS) window.shift();
    window.push(r);
    const ms = r.t - originMs - pausedBefore(r.t) - lagMs;
    if (ms < 0) continue;
    const most = Math.max(...window.map((w) => w.participants.length));
    const s = { ms, speaking: r.speaking, participants: r.participants, me: r.me, most };
    if (!r.ok) s.ok = false;
    out.push(s);
  }
  return out;
}

function sidecarPath(outputDir, audioFilePath) {
  const stem = path.basename(audioFilePath, path.extname(audioFilePath));
  return path.join(outputDir, `${stem}${SIDECAR_SUFFIX}`);
}

/**
 * One recording's watch. `spawn` starts the helper; `readCall` is
 * call-names-parse.js's. Returns null when the helper is missing.
 */
function createCallNamesSession({ spawn, helperPath, readCall, myNames = [], log = () => {}, now = Date.now, existsSync = fs.existsSync }) {
  if (!helperPath || !existsSync(helperPath)) {
    log('[call-names] helper missing; speaker names from the call app are off');
    return null;
  }
  const readings = [];
  const pauses = [];
  let pausedAt = null;
  let originMs = null;
  let proc = null;
  let buf = '';
  let lastError = null;
  let named = 0;

  try {
    proc = spawn(helperPath, [String(WATCH_EVERY_MS)], { stdio: ['pipe', 'pipe', 'ignore'] });
  } catch (e) {
    log(`[call-names] helper failed to start: ${e.message}`);
    return null;
  }
  log('[call-names] watching the call app');
  proc.on('error', (e) => log(`[call-names] helper error: ${e.message}`));
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (chunk) => {
    buf += chunk;
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      const r = readLine(line, readCall, myNames);
      if (!r) continue;
      // Say once when the reason for reading nothing changes; never names.
      if (!r.ok && r.error !== lastError) { lastError = r.error; log(`[call-names] ${r.error.split(' (')[0]}`); }
      if (r.ok) { if (lastError) log('[call-names] reading the call'); lastError = null; if (r.speaking.length) named++; }
      if (readings.length < MAX_READINGS) readings.push(r);
    }
  });

  const stopHelper = () => {
    if (!proc) return;
    try { proc.stdin.end(); } catch (_) { /* already closed */ }
    const p = proc;
    proc = null;
    setTimeout(() => { try { p.kill(); } catch (_) { /* gone */ } }, 2000).unref?.();
  };

  return {
    /** The audio file began now (open-system-audio-file). */
    markAudioStart() { if (originMs == null) originMs = now(); },
    pause() { if (pausedAt == null) pausedAt = now(); },
    resume() { if (pausedAt != null) { pauses.push([pausedAt, now()]); pausedAt = null; } },
    stop() { if (pausedAt != null) this.resume(); stopHelper(); },
    get readingCount() { return readings.length; },
    /**
     * Write the sidecar for the closed audio file. Returns its path, or null
     * when the app was never read (no call, no permission): no file then.
     */
    write(outputDir, audioFilePath, writeFileSync = fs.writeFileSync) {
      this.stop();
      if (originMs == null || !readings.some((r) => r.ok && r.participants.length)) {
        log(`[call-names] nothing to keep (${readings.length} readings)`);
        return null;
      }
      const samples = toSamples(readings, originMs, pauses);
      const file = sidecarPath(outputDir, audioFilePath);
      const names = [...new Set(myNames.filter((n) => typeof n === 'string' && n.trim()))];
      writeFileSync(file, JSON.stringify({ format: 1, my_names: names, samples }));
      log(`[call-names] kept ${samples.length} readings, ${named} with a speaker`);
      return file;
    },
  };
}

module.exports = { createCallNamesSession, toSamples, readLine, kindOf, sidecarPath, SIDECAR_SUFFIX, APP_LAG_MS, WATCH_EVERY_MS };
