"""Mic echo cancellation before speech recognition (src.echo_cancel)."""

import tempfile
import time
import unittest
import wave
from pathlib import Path

import numpy as np

from src.echo_cancel import EchoCanceller, cancel_echo_file, detect_echo_lag

RATE = 16000


def speechlike(seconds, seed, on_off):
    """Noise shaped like speech: syllable-rate bursts inside (start, end) spans."""
    rng = np.random.default_rng(seed)
    n = int(seconds * RATE)
    x = rng.standard_normal(n).astype(np.float32)
    # Low-pass a little and modulate at a syllable rate.
    x = np.convolve(x, np.ones(4) / 4, mode="same")
    t = np.arange(n) / RATE
    env = 0.5 + 0.5 * np.sin(2 * np.pi * (3 + seed % 3) * t)
    gate = np.zeros(n, dtype=np.float32)
    for a, b in on_off:
        gate[int(a * RATE):int(b * RATE)] = 1.0
    return (0.2 * x * env * gate).astype(np.float32)


def room(far, delay_s=0.12, gain=0.5, seed=7):
    rng = np.random.default_rng(seed)
    ir = rng.standard_normal(800).astype(np.float32) * np.exp(-np.arange(800) / 120.0)
    ir = ir / np.abs(ir).sum() * gain * 4
    echo = np.convolve(far, ir)[:len(far)]
    d = int(delay_s * RATE)
    return np.concatenate([np.zeros(d, dtype=np.float32), echo[:-d]]).astype(np.float32)


def write(path, x):
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(RATE)
        wf.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())


def read(path):
    with wave.open(str(path), "rb") as wf:
        return np.frombuffer(wf.readframes(wf.getnframes()), dtype="<i2").astype(np.float32) / 32768.0


def db(x):
    return 10 * np.log10(np.mean(x ** 2) + 1e-12)


class EchoCancelTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        # 40 s: the other side talks most of the time, you talk in two stretches.
        far_spans = [(1, 9), (10, 18), (20, 27), (29, 39)]
        near_spans = [(9, 12), (27, 31)]
        self.far = speechlike(40, 1, far_spans) + 1e-4 * np.random.default_rng(3).standard_normal(40 * RATE).astype(np.float32)
        self.near = speechlike(40, 2, near_spans)
        self.noise = 1e-4 * np.random.default_rng(4).standard_normal(40 * RATE).astype(np.float32)
        self.mic = self.near + room(self.far) + self.noise
        self.mic_path, self.sys_path = Path(self.tmp.name, "mic.wav"), Path(self.tmp.name, "sys.wav")
        write(self.mic_path, self.mic)
        write(self.sys_path, self.far)

    def test_echo_is_detected_at_the_room_lag(self):
        lag = detect_echo_lag(self.mic_path, self.sys_path)
        self.assertIsNotNone(lag)
        self.assertAlmostEqual(lag, 0.12, delta=0.1)

    def test_headphones_no_echo_means_no_processing(self):
        write(self.mic_path, self.near + self.noise)
        self.assertIsNone(detect_echo_lag(self.mic_path, self.sys_path))
        self.assertIsNone(cancel_echo_file(self.mic_path, self.sys_path))

    def test_echo_drops_and_your_own_voice_stays(self):
        out = cancel_echo_file(self.mic_path, self.sys_path)
        self.assertIsNotNone(out)
        self.addCleanup(lambda: out.unlink(missing_ok=True))
        cleaned = read(out)
        self.assertEqual(len(cleaned), len(self.mic))
        # Other side only, early (still converging) and late (converged).
        for (a, b), at_least in (((2, 8), 10), ((33, 38), 20)):
            self.assertGreater(db(self.mic[a * RATE:b * RATE]) - db(cleaned[a * RATE:b * RATE]), at_least)
        # Your own voice alone, and while both sides talk: it survives, with
        # less of the other side left under it than before.
        for a, b in ((30.5, 30.9), (10, 12), (29.2, 30.8)):
            a, b = int(a * RATE), int(b * RATE)
            self.assertGreater(np.corrcoef(cleaned[a:b], self.near[a:b])[0, 1], 0.99)
            before = db(self.mic[a:b] - self.near[a:b])
            after = db(cleaned[a:b] - self.near[a:b])
            self.assertLess(after, before - 6)

    def test_chunk_size_does_not_change_the_result(self):
        far = room(self.far)
        whole = EchoCanceller().process(self.mic[:RATE * 4], far[:RATE * 4])
        split = EchoCanceller()
        parts = [split.process(self.mic[i:i + 1000], far[i:i + 1000]) for i in range(0, RATE * 4, 1000)]
        self.assertTrue(np.allclose(whole, np.concatenate(parts), atol=1e-5))

    def test_fast_enough_for_long_meetings(self):
        start = time.perf_counter()
        cancel_echo_file(self.mic_path, self.sys_path)
        per_hour = (time.perf_counter() - start) / 40 * 3600
        self.assertLess(per_hour, 300, f"{per_hour:.0f}s per hour of audio")


if __name__ == "__main__":
    unittest.main()
