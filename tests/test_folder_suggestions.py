import json
import tempfile
import unittest
from pathlib import Path

from src import folder_suggestions as fs

FOLDERS = [
    {"id": "f1", "name": "Finance"},
    {"id": "f2", "name": "Hiring"},
    {"id": "f3", "name": "Client Desch"},
]


class _Stub:
    def __init__(self, reply=None, error=None):
        self.reply, self.error, self.prompts = reply, error, []

    def short_completion(self, prompt, timeout_seconds=30):
        self.prompts.append(prompt)
        if self.error:
            raise self.error
        return self.reply


class ParseChoiceTests(unittest.TestCase):
    def test_number(self):
        self.assertEqual(fs.parse_choice("2", FOLDERS)["id"], "f2")

    def test_zero_and_out_of_range_mean_none(self):
        self.assertIsNone(fs.parse_choice("0", FOLDERS))
        self.assertIsNone(fs.parse_choice("9", FOLDERS))
        self.assertIsNone(fs.parse_choice("", FOLDERS))

    def test_reasoning_then_answer_on_last_line(self):
        reply = "<think>It is about money, so 1.</think>\nThe meeting is budget related.\n1"
        self.assertEqual(fs.parse_choice(reply, FOLDERS)["id"], "f1")

    def test_name_instead_of_number(self):
        self.assertEqual(fs.parse_choice("**Client Desch**", FOLDERS)["id"], "f3")

    def test_unclear_answer_is_none(self):
        self.assertIsNone(fs.parse_choice("Not sure", FOLDERS))


class SuggestTests(unittest.TestCase):
    def test_prompt_lists_folders_and_summary(self):
        stub = _Stub("1")
        got = fs.suggest_folder(stub, "Q3 budget", "We reviewed the budget.", FOLDERS)
        self.assertEqual(got, {"id": "f1", "name": "Finance"})
        self.assertIn("1. Finance", stub.prompts[0])
        self.assertIn("3. Client Desch", stub.prompts[0])
        self.assertIn("We reviewed the budget.", stub.prompts[0])

    def test_no_folders_or_summary_asks_nothing(self):
        stub = _Stub("1")
        self.assertIsNone(fs.suggest_folder(stub, "t", "summary", []))
        self.assertIsNone(fs.suggest_folder(stub, "t", "  ", FOLDERS))
        self.assertEqual(stub.prompts, [])

    def test_model_error_is_none(self):
        self.assertIsNone(fs.suggest_folder(_Stub(error=RuntimeError("down")), "t", "s", FOLDERS))


class StoreTests(unittest.TestCase):
    def test_sidecar_written_next_to_note_and_removed_on_none(self):
        with tempfile.TemporaryDirectory() as d:
            note = Path(d) / "meeting_x_summary.md"
            note.write_text("x")
            got = fs.suggest_and_store(_Stub("2"), note, "t", "Hiring plan", FOLDERS)
            self.assertEqual(got["id"], "f2")
            side = Path(d) / "meeting_x_folder_suggestion.json"
            self.assertEqual(json.loads(side.read_text()), {"folder_id": "f2", "folder_name": "Hiring"})
            self.assertEqual(fs.load_suggestion(note)["folder_id"], "f2")
            fs.suggest_and_store(_Stub("0"), note, "t", "Lunch", FOLDERS)
            self.assertFalse(side.exists())
            self.assertIsNone(fs.load_suggestion(note))

    def test_sidecar_path_for_json_notes(self):
        self.assertEqual(fs.sidecar_path("/o/a_summary.json").name, "a_folder_suggestion.json")


if __name__ == "__main__":
    unittest.main()
