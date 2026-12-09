import json
import tempfile
import unittest
from pathlib import Path

from src import call_names as cn


def S(ms, speaking=(), participants=(), me=None, ok=True, most=None):
    return {"ms": float(ms), "speaking": list(speaking), "participants": list(participants),
            "me": me, "ok": ok, "most": most}


def readings(start, end, every=400, **kw):
    return [S(ms, **kw) for ms in range(start, end, every)]


GROUP = ["Ana Ruiz", "Dana Smith", "Cy Lam", "Me Myself"]


class NameForTests(unittest.TestCase):
    def test_the_person_marked_for_most_of_the_line(self):
        samples = readings(0, 3000, speaking=["Ana Ruiz"], participants=GROUP, me="Me Myself")
        samples += readings(3000, 4000, speaking=["Dana Smith"], participants=GROUP, me="Me Myself")
        self.assertEqual(cn.name_for(0, 4000, samples), "Ana Ruiz")
        self.assertIsNone(cn.name_for(2000, 4000, samples))  # half and half: nobody

    def test_two_marked_at_once_names_nobody(self):
        samples = readings(0, 4000, speaking=["Ana Ruiz", "Dana Smith"], participants=GROUP, me="Me Myself")
        self.assertIsNone(cn.name_for(0, 4000, samples))

    def test_never_my_own_name(self):
        samples = readings(0, 4000, speaking=["Me Myself"], participants=GROUP, me="Me Myself")
        self.assertIsNone(cn.name_for(0, 4000, samples))
        samples = readings(0, 4000, speaking=["Sebas Boer"], participants=GROUP + ["Sebas Boer"])
        self.assertIsNone(cn.name_for(0, 4000, samples, my_names=["Boer, Sebas"]))

    def test_one_other_person_names_every_line(self):
        samples = readings(0, 4000, participants=["Ana Ruiz", "Me Myself"], me="Me Myself")
        self.assertEqual(cn.name_for(0, 4000, samples), "Ana Ruiz")
        # a stage showing two of a bigger call is not a call of two
        samples = readings(0, 4000, participants=["Ana Ruiz", "Me Myself"], me="Me Myself", most=6)
        self.assertIsNone(cn.name_for(0, 4000, samples))

    def test_a_stuck_reader_holds_at_most_two_seconds(self):
        samples = [S(0, speaking=["Ana Ruiz"], participants=GROUP, me="Me Myself")]
        self.assertEqual(cn.name_for(0, 2000, samples), "Ana Ruiz")
        self.assertIsNone(cn.name_for(0, 10000, samples))

    def test_unreadable_moments_name_nobody(self):
        samples = readings(0, 4000, speaking=["Ana Ruiz"], participants=GROUP, me="Me Myself", ok=False)
        self.assertIsNone(cn.name_for(0, 4000, samples))

    def test_a_steady_mark_on_a_crowded_stage_is_not_talking(self):
        samples = []
        for i, ms in enumerate(range(0, 60000, 400)):
            third = "Cy Lam" if i % 20 < 10 else "Dana Smith"
            samples.append(S(ms, speaking=["Ana Ruiz", third], participants=GROUP, me="Me Myself"))
        # Ana is marked all along beside whoever talks: she is not the speaker
        self.assertEqual(cn.name_for(0, 3900, samples), "Cy Lam")

    def test_family_given_order_compares_equal(self):
        self.assertEqual(cn.norm("Okafor, Riley"), cn.norm("Riley Okafor"))
        self.assertNotEqual(cn.norm("Okafor, Jr."), cn.norm("Jr. Okafor"))


class NameSystemTurnsTests(unittest.TestCase):
    def setUp(self):
        self.samples = readings(0, 10000, speaking=["Ana Ruiz"], participants=GROUP, me="Me Myself")
        self.samples += readings(10000, 20000, speaking=["Dana Smith"], participants=GROUP, me="Me Myself")

    def test_diarized_clusters_are_renamed_whole(self):
        turns = [
            (0.0, "You", "hi", "mic", "0"),
            (1.0, "Others", "a1", "system", "s0"),
            (5.0, "Others", "a2", "system", "s0"),
            (11.0, "__diar__Others__s1", "b1", "system", "s1"),
            (15.0, "__diar__Others__s1", "b2", "system", "s1"),
        ]
        spans = {1: (1.0, 4.0), 2: (5.0, 9.0), 3: (11.0, 14.0), 4: (15.0, 19.0)}
        out, stats = cn.name_system_turns(turns, spans, self.samples, diarized=True)
        self.assertEqual([t[1] for t in out], ["You", "Ana Ruiz", "Ana Ruiz", "Dana Smith", "Dana Smith"])
        self.assertEqual([t[4] for t in out], [t[4] for t in turns])  # provenance untouched
        self.assertEqual(stats["call_names_people"], 2)

    def test_a_cluster_with_no_clear_name_keeps_its_label(self):
        turns = [(8.0, "Others", "mixed", "system", "s0"), (11.0, "Others", "mixed", "system", "s0")]
        spans = {0: (8.0, 10.0), 1: (10.0, 12.0)}
        out, _ = cn.name_system_turns(turns, spans, self.samples, diarized=True)
        self.assertEqual([t[1] for t in out], ["Others", "Others"])

    def test_undiarized_lines_are_named_one_by_one(self):
        turns = [(1.0, "Others", "a", "system", None), (12.0, "Others", "b", "system", None),
                 (30.0, "Others", "c", "system", None)]
        spans = {0: (1.0, 3.0), 1: (12.0, 14.0), 2: (30.0, 32.0)}
        out, _ = cn.name_system_turns(turns, spans, self.samples, diarized=False)
        self.assertEqual([t[1] for t in out], ["Ana Ruiz", "Dana Smith", "Others"])

    def test_names_that_would_break_a_label_are_cleaned_or_refused(self):
        samples = readings(0, 4000, participants=["Ana [Host]", "Me"], me="Me")
        out, _ = cn.name_system_turns([(0.0, "Others", "x", "system", None)], {0: (0.0, 3.0)}, samples, False)
        self.assertEqual(out[0][1], "Ana (Host)")
        samples = readings(0, 4000, participants=["You", "Me"], me="Me")
        out, _ = cn.name_system_turns([(0.0, "Others", "x", "system", None)], {0: (0.0, 3.0)}, samples, False)
        self.assertEqual(out[0][1], "Others")

    def test_no_samples_changes_nothing(self):
        turns = [(0.0, "Others", "x", "system", None)]
        self.assertEqual(cn.name_system_turns(turns, {0: (0.0, 1.0)}, [], False)[0], turns)


class SidecarTests(unittest.TestCase):
    def test_load_sorts_and_validates(self):
        with tempfile.TemporaryDirectory() as d:
            p = cn.sidecar_path(d, "m1")
            p.write_text(json.dumps({"format": 1, "samples": [
                {"ms": 800, "speaking": ["B"], "participants": ["A", "B"], "me": "A"},
                {"ms": 0, "speaking": [3, "A"], "participants": []},
                {"nope": True},
            ]}))
            samples = cn.load_samples(p)
            self.assertEqual([s["ms"] for s in samples], [0.0, 800.0])
            self.assertEqual(samples[0]["speaking"], ["A"])
            p.write_text(json.dumps({"format": 1, "samples": [{"ms": 1, "speaking": 5, "participants": "Ana"}]}))
            self.assertEqual(cn.load_samples(p)[0]["speaking"], [])
            p.write_text(json.dumps({"format": 99, "samples": []}))
            self.assertEqual(cn.load_samples(p), [])
            self.assertEqual(cn.load_samples(Path(d) / "missing.json"), [])

    def test_my_names_are_read_from_the_sidecar(self):
        with tempfile.TemporaryDirectory() as d:
            p = cn.sidecar_path(d, "m1")
            p.write_text(json.dumps({"format": 1, "my_names": ["Sebas Boer", 4, " "], "samples": []}))
            self.assertEqual(cn.load_my_names(p), ["Sebas Boer"])


if __name__ == "__main__":
    unittest.main()


class TranscriberHookTests(unittest.TestCase):
    def test_spans_come_from_the_system_segments(self):
        from src import transcriber
        samples = readings(0, 10000, speaking=["Ana Ruiz"], participants=GROUP, me="Me Myself")
        turns = [(0.5, "You", "hi", "mic", None), (2.0, "Others", "budget", "system", None)]
        segments = [{"start": 2.0, "end": 6.0, "text": "budget"}]
        diag = {}
        out = transcriber._apply_call_names(turns, segments, samples, False, diag)
        self.assertEqual([t[1] for t in out], ["You", "Ana Ruiz"])
        self.assertEqual(diag["call_names_named_turns"], 1)

    def test_my_own_name_from_the_sidecar_is_never_given(self):
        from src import transcriber
        samples = readings(0, 10000, speaking=["Sebas Boer"], participants=GROUP + ["Sebas Boer"])
        turns = [(2.0, "Others", "echo", "system", None)]
        out = transcriber._apply_call_names(turns, [{"start": 2.0, "end": 6.0}], samples, False, {},
                                            my_names=["Sebas Boer"])
        self.assertEqual(out[0][1], "Others")

    def test_a_failure_keeps_the_labels(self):
        from src import transcriber
        turns = [(2.0, "Others", "budget", "system", None)]
        out = transcriber._apply_call_names(turns, [{"start": 2.0, "end": 6.0}], [{"broken": True}], False, {})
        self.assertEqual(out, turns)
