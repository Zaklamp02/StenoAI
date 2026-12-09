"""Short lines with no sound under them are dropped (src.transcriber._drop_phantom_segments)."""

import math
import struct
import tempfile
import unittest
import wave
from pathlib import Path

from src.transcriber import _drop_phantom_segments

RATE = 16000


def write_wav(path: Path, spans):
    """Quiet noise floor with loud tone bursts over ``spans`` (start_s, end_s), 6 s long."""
    frames = bytearray()
    for i in range(RATE * 6):
        t = i / RATE
        loud = spans == "all" or any(a <= t < b for a, b in spans)
        value = 0.3 * math.sin(2 * math.pi * 220 * t) if loud else 0.002 * math.sin(2 * math.pi * 3000 * t)
        frames += struct.pack("<h", int(value * 32767))
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(RATE)
        wf.writeframes(bytes(frames))


class PhantomSegmentTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.wav = Path(self.tmp.name, "mic.wav")
        write_wav(self.wav, [(1.0, 2.0)])

    def test_a_short_line_over_silence_goes(self):
        segs = [{"start": 1.1, "end": 1.8, "text": "Yes."},
                {"start": 4.0, "end": 4.4, "text": "Thank you."}]
        kept, dropped = _drop_phantom_segments(segs, self.wav)
        self.assertEqual([s["text"] for s in kept], ["Yes."])
        self.assertEqual(dropped, 1)

    def test_long_lines_always_stay_even_over_silence(self):
        segs = [{"start": 4.0, "end": 5.0, "text": "one two three four five six"}]
        self.assertEqual(_drop_phantom_segments(segs, self.wav), (segs, 0))

    def test_rough_timing_next_to_speech_is_kept(self):
        # Ends 0.2 s before the speech starts: inside the margin, so it stays.
        segs = [{"start": 0.5, "end": 0.8, "text": "Okay."}]
        self.assertEqual(_drop_phantom_segments(segs, self.wav)[1], 0)

    def test_a_channel_that_never_goes_quiet_keeps_everything(self):
        # Sound all along: the floor is the sound itself, so nothing can be
        # told to have no sound under it.
        loud = Path(self.tmp.name, "loud.wav")
        write_wav(loud, "all")
        segs = [{"start": 4.0, "end": 4.4, "text": "Bye."}]
        self.assertEqual(_drop_phantom_segments(segs, loud), (segs, 0))

    def test_unreadable_audio_keeps_everything(self):
        segs = [{"start": 4.0, "end": 4.4, "text": "Bye."}]
        self.assertEqual(_drop_phantom_segments(segs, Path(self.tmp.name, "missing.wav")), (segs, 0))


if __name__ == "__main__":
    unittest.main()
