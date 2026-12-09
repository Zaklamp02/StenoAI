"""Echo cancellation for the mic channel before speech recognition.

Without headphones the mic hears the other side through the speakers, so the
same words land on both channels. The system channel is the call app's own
output and holds the clean copy; this removes it from a copy of the mic track
that only speech recognition reads. The recording itself, and the files the
speaker diarizer reads, stay as they were. Idea from Yogurt (FrigadeHQ/yogurt,
app/src/main/asr/aec.ts and echoDetect.ts, MIT); Yogurt runs WebRTC's AEC3,
this is a numpy partitioned-block frequency-domain adaptive filter, which needs
no native dependency on any platform.

Two steps:

* ``detect_echo_lag`` decides from the audio, not the words, whether the other
  side reaches the mic: over 2 s windows where both channels carry sound, the
  mic's loudness envelope follows the system's at the same lag every time.
  Two people talking over each other correlate now and then at random lags, so
  echo is a share of windows at a steady lag, never a single hit. No evidence,
  no processing: with headphones the mic track goes to recognition untouched.
* ``cancel_echo_file`` then runs the adaptive filter with the system channel as
  reference, block by block, so an hour of audio never sits in memory. It
  runs twice: the first pass only learns the room's echo path, the second
  starts from it and writes the cleaned track, so the opening minutes are
  cleaned as well as the rest.

Never raises into the caller: on any problem the original mic file is used.
"""

from __future__ import annotations

import logging
import os
import tempfile
import wave
from pathlib import Path
from typing import Optional

logger = logging.getLogger(__name__)

# Detection
ENV_HOP_S = 0.05            # loudness envelope frame
WINDOW_FRAMES = 40          # 2 s windows
WINDOW_STEP = 20            # half-overlapping
MAX_LAG_FRAMES = 12         # 600 ms: speakers -> room -> mic, plus capture skew
ACTIVE_X_FLOOR = 3.0        # a frame carries sound above this many times the floor
MIN_CORRELATION = 0.6       # a window "follows" at its best lag
MIN_ACTIVE_WINDOWS = 6      # too little overlap to judge: no echo
MIN_ECHO_SHARE = 0.3        # share of active windows at the steady lag (+-1 frame)

# Cancellation
BLOCK = 512                 # samples per block (32 ms at 16 kHz)
PARTITIONS = 12             # 12 x 32 ms = 384 ms of echo path after the lag
STEP = 0.4                  # normalised step size
PRE_LAG_S = 0.08            # start the filter this much before the detected lag
POWER_SMOOTHING = 0.9
FAR_ACTIVE_RMS = 1e-3       # adapt only while the other side makes sound
COPY_RATIO = 0.7            # background cancels this much better: foreground takes it
# Residual echo: speech recognition loudness-normalises the mic, which would
# lift a -30 dB leftover of the other side back into words. A block where the
# other side talks and what is left sits this far under the echo estimate is
# only leftover, and is turned down; your own voice keeps it above the line.
RESIDUAL_BELOW_ECHO_DB = 12.0
RESIDUAL_GAIN = 10 ** (-30 / 20)


def _read_pcm16_mono(wf: wave.Wave_read, n: int):
    import numpy as np
    raw = wf.readframes(n)
    if not raw:
        return np.zeros(0, dtype=np.float32)
    return np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0


def _open_compatible(mic_path, system_path):
    """Both files as PCM16 mono at one rate, or (None, None)."""
    mic = wave.open(str(mic_path), "rb")
    sysf = wave.open(str(system_path), "rb")
    ok = all(w.getsampwidth() == 2 and w.getnchannels() == 1 and w.getcomptype() == "NONE"
             for w in (mic, sysf)) and mic.getframerate() == sysf.getframerate()
    if not ok:
        mic.close()
        sysf.close()
        return None, None
    return mic, sysf


def _envelope(path, rate: int):
    import numpy as np
    hop = max(1, int(rate * ENV_HOP_S))
    out = []
    with wave.open(str(path), "rb") as wf:
        while True:
            x = _read_pcm16_mono(wf, hop * 200)
            if not len(x):
                break
            usable = len(x) - len(x) % hop
            if usable:
                frames = x[:usable].reshape(-1, hop)
                out.append(np.sqrt(np.mean(frames ** 2, axis=1)))
    return np.concatenate(out) if out else np.zeros(0, dtype=np.float32)


def detect_echo_lag(mic_path, system_path) -> Optional[float]:
    """Seconds the system channel's sound takes to reach the mic, or None when
    there is no steady evidence of echo."""
    try:
        import numpy as np
        mic, sysf = _open_compatible(mic_path, system_path)
        if mic is None:
            return None
        rate = mic.getframerate()
        mic.close()
        sysf.close()
        em, es = _envelope(mic_path, rate), _envelope(system_path, rate)
        n = min(len(em), len(es))
        if n < WINDOW_FRAMES + MAX_LAG_FRAMES:
            return None
        em, es = em[:n], es[:n]
        floor_m = max(float(np.percentile(em, 20)), 1e-5)
        floor_s = max(float(np.percentile(es, 20)), 1e-5)
        lags, active = [], 0
        for start in range(0, n - WINDOW_FRAMES - MAX_LAG_FRAMES, WINDOW_STEP):
            s = es[start:start + WINDOW_FRAMES]
            m_all = em[start:start + WINDOW_FRAMES + MAX_LAG_FRAMES]
            if (s > floor_s * ACTIVE_X_FLOOR).mean() < 0.3 or (m_all > floor_m * ACTIVE_X_FLOOR).mean() < 0.3:
                continue
            active += 1
            s_c = s - s.mean()
            s_n = float(np.sqrt((s_c ** 2).sum()))
            if s_n == 0:
                continue
            best, best_lag = -1.0, 0
            for lag in range(MAX_LAG_FRAMES + 1):
                m = m_all[lag:lag + WINDOW_FRAMES]
                m_c = m - m.mean()
                m_n = float(np.sqrt((m_c ** 2).sum()))
                if m_n == 0:
                    continue
                c = float((s_c * m_c).sum()) / (s_n * m_n)
                if c > best:
                    best, best_lag = c, lag
            if best >= MIN_CORRELATION:
                lags.append(best_lag)
        if active < MIN_ACTIVE_WINDOWS or not lags:
            return None
        counts = np.bincount(lags, minlength=MAX_LAG_FRAMES + 2)
        mode = int(np.argmax(counts))
        steady = int(counts[max(0, mode - 1):mode + 2].sum())
        if steady / active < MIN_ECHO_SHARE:
            return None
        return mode * ENV_HOP_S
    except Exception as e:
        logger.debug(f"Echo detection skipped: {type(e).__name__}")
        return None


class EchoCanceller:
    """Partitioned-block frequency-domain NLMS (overlap-save). Feed it the mic
    and the (lag-aligned) system signal in chunks of any length; it returns the
    mic with the system's echo removed, keeping its state between chunks. A
    partial last block is held until ``flush``, which returns it unchanged."""

    def __init__(self, *, block: int = BLOCK, partitions: int = PARTITIONS, step: float = STEP):
        import numpy as np
        self._np = np
        self.block, self.partitions, self.step = block, partitions, step
        bins = block + 1
        self._X = np.zeros((partitions, bins), dtype=np.complex64)
        self._W = np.zeros((partitions, bins), dtype=np.complex64)
        self._W_fg = np.zeros((partitions, bins), dtype=np.complex64)
        self._xbuf = np.zeros(2 * block, dtype=np.float32)
        self._power = np.full(bins, 1e-6, dtype=np.float32)
        self._near = np.zeros(0, dtype=np.float32)
        self._far = np.zeros(0, dtype=np.float32)
        self._gain = 1.0

    def _block(self, d, x):
        np, b = self._np, self.block
        self._xbuf = np.concatenate([self._xbuf[b:], x])
        self._X = np.roll(self._X, 1, axis=0)
        self._X[0] = np.fft.rfft(self._xbuf)
        # Two filters (Ochiai's foreground/background): the background adapts
        # on every block the other side makes sound, and drifts while both
        # sides talk at once; the foreground only takes its weights when they
        # clearly cancel better, and is the one whose output is used.
        y_bg = np.fft.irfft((self._W * self._X).sum(axis=0), n=2 * b)[b:]
        y_fg = np.fft.irfft((self._W_fg * self._X).sum(axis=0), n=2 * b)[b:]
        e_bg = (d - y_bg).astype(np.float32)
        e_fg = (d - y_fg).astype(np.float32)
        p_d, p_bg, p_fg = float(np.mean(d ** 2)), float(np.mean(e_bg ** 2)), float(np.mean(e_fg ** 2))
        if p_bg < COPY_RATIO * p_fg and p_bg < p_d:
            self._W_fg = self._W.copy()
            e_fg, p_fg = e_bg, p_bg
            y_fg = y_bg
        far_active = float(np.sqrt(np.mean(x ** 2))) >= FAR_ACTIVE_RMS
        p_y = float(np.mean(y_fg ** 2))
        residual_only = far_active and p_y > 0 and p_fg < p_y * 10 ** (-RESIDUAL_BELOW_ECHO_DB / 10)
        target = RESIDUAL_GAIN if residual_only else 1.0
        if far_active:
            self._power = (POWER_SMOOTHING * self._power
                           + (1 - POWER_SMOOTHING) * (np.abs(self._X) ** 2).sum(axis=0)).astype(np.float32)
            E = np.fft.rfft(np.concatenate([np.zeros(b, dtype=np.float32), e_bg]))
            g = np.fft.irfft(self.step * np.conj(self._X) * E / (self._power + 1e-6), n=2 * b, axis=1)
            g[:, b:] = 0.0  # gradient constraint: keep the filter causal and linear
            self._W += np.fft.rfft(g, axis=1).astype(np.complex64)
        # Never hand recognition something louder than what the mic heard.
        out = e_fg if p_fg <= p_d else d.astype(np.float32)
        # Ramp the residual gain across the block so it never clicks.
        ramp = np.linspace(self._gain, target, b, endpoint=False, dtype=np.float32)
        self._gain = target
        return (out * ramp).astype(np.float32)

    def process(self, near, far):
        np, b = self._np, self.block
        self._near = np.concatenate([self._near, near])
        self._far = np.concatenate([self._far, far])
        whole = len(self._near) - len(self._near) % b
        out = [self._block(self._near[i:i + b], self._far[i:i + b]) for i in range(0, whole, b)]
        self._near, self._far = self._near[whole:], self._far[whole:]
        return np.concatenate(out) if out else np.zeros(0, dtype=np.float32)

    def flush(self):
        tail, self._near = self._near, self._np.zeros(0, dtype=self._np.float32)
        return tail

    def restart_with_learned_path(self):
        """Start again from the top of the recording with the echo path
        learned so far. Offline, the filter can listen to the whole meeting
        once before cleaning it, so the first minutes are not left to a
        filter that is still converging."""
        np = self._np
        self._W_fg = self._W.copy()
        self._X[:] = 0
        self._xbuf[:] = 0
        self._gain = 1.0
        self._near = np.zeros(0, dtype=np.float32)
        self._far = np.zeros(0, dtype=np.float32)


def cancel_echo_file(mic_path, system_path) -> Optional[Path]:
    """A temp WAV of the mic channel with the system channel's echo removed,
    or None when there is no echo to remove (or anything goes wrong). The
    caller deletes the returned file."""
    lag = detect_echo_lag(mic_path, system_path)
    if lag is None:
        return None
    out_path = None
    try:
        import numpy as np
        mic, sysf = _open_compatible(mic_path, system_path)
        if mic is None:
            return None
        rate = mic.getframerate()
        # The filter starts just before the room's lag; its partitions cover the rest.
        delay = max(0, int((lag - PRE_LAG_S) * rate))
        fd, name = tempfile.mkstemp(prefix="stenoai_aec_", suffix=".wav")
        os.close(fd)
        out_path = Path(name)
        chunk = BLOCK * 64
        canceller = EchoCanceller()

        def to_pcm(a):
            return (np.clip(a, -1.0, 1.0) * 32767).astype("<i2").tobytes()

        def run(write):
            mic.rewind()
            sysf.rewind()
            far_pending = np.zeros(delay, dtype=np.float32)
            while True:
                near = _read_pcm16_mono(mic, chunk)
                if not len(near):
                    break
                far = np.concatenate([far_pending, _read_pcm16_mono(sysf, chunk)])
                if len(far) < len(near):
                    far = np.concatenate([far, np.zeros(len(near) - len(far), dtype=np.float32)])
                far_pending = far[len(near):]
                cleaned = canceller.process(near, far[:len(near)])
                if write:
                    write(cleaned)
            tail = canceller.flush()
            if write:
                write(tail)

        with mic, sysf, wave.open(name, "wb") as out:
            out.setnchannels(1)
            out.setsampwidth(2)
            out.setframerate(rate)
            run(None)  # learn the room's echo path over the whole meeting
            canceller.restart_with_learned_path()
            run(lambda a: out.writeframes(to_pcm(a)))
        logger.info(f"Echo of the other side found on the mic (lag {lag:.2f}s); cancelled it for transcription")
        return out_path
    except Exception as e:
        logger.warning(f"Echo cancellation skipped: {type(e).__name__}", exc_info=logger.isEnabledFor(logging.DEBUG))
        if out_path is not None:
            try:
                out_path.unlink()
            except OSError:
                pass
        return None
