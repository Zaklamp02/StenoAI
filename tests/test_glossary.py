"""User glossary: parsing, and how it reaches the speech prompt and the summary prompt."""

import tempfile
import unittest
from pathlib import Path
from unittest import mock

from simple_recorder import _meeting_context_for_note
from src.glossary import (
    GlossaryEntry,
    MAX_ENTRIES,
    glossary_path,
    glossary_words,
    load_glossary,
    parse_glossary,
)
from src.meeting_context import build_meeting_context
from tests.test_meeting_context import synthetic_event

SAMPLE = """# clients
Desch: Desch Plantpak, client in Waalwijk, often heard as "Dash"
De Heus: animal feed client, heard as "de hose"

RAGAS
"""


class ParseGlossaryTests(unittest.TestCase):
    def test_word_note_pairs_and_bare_words(self):
        entries = parse_glossary(SAMPLE)
        self.assertEqual(glossary_words(entries), ["Desch", "De Heus", "RAGAS"])
        self.assertEqual(entries[0].note, 'Desch Plantpak, client in Waalwijk, often heard as "Dash"')
        self.assertEqual(entries[2], GlossaryEntry("RAGAS", ""))

    def test_comments_blank_lines_and_empty_words_are_skipped(self):
        self.assertEqual(parse_glossary("# c\n\n   \n: only a note\nWord\n"), [GlossaryEntry("Word", "")])

    def test_note_may_contain_colons(self):
        entry = parse_glossary("Weave: ACI Weave, platform: heard as Beef")[0]
        self.assertEqual(entry.word, "Weave")
        self.assertEqual(entry.note, "ACI Weave, platform: heard as Beef")

    def test_duplicate_word_keeps_the_first_in_any_case(self):
        entries = parse_glossary("Desch: first\ndesch: second\n")
        self.assertEqual(entries, [GlossaryEntry("Desch", "first")])

    def test_bom_and_whitespace(self):
        self.assertEqual(parse_glossary("﻿  De   Heus  :  feed   client \n"),
                         [GlossaryEntry("De Heus", "feed client")])

    def test_entry_count_is_capped(self):
        text = "\n".join(f"Word{i}" for i in range(MAX_ENTRIES + 50))
        self.assertEqual(len(parse_glossary(text)), MAX_ENTRIES)


class LoadGlossaryTests(unittest.TestCase):
    def test_missing_file_is_empty(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(load_glossary(Path(tmp) / "glossary.txt"), [])

    def test_unreadable_file_is_empty_not_an_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "glossary.txt"
            path.write_bytes(b"\xff\xfe\x00bad")
            self.assertEqual(load_glossary(path), [])

    def test_default_path_follows_the_user_data_dir(self):
        with tempfile.TemporaryDirectory() as tmp, \
                mock.patch.dict("os.environ", {"STENOAI_USER_DATA_DIR": tmp}):
            self.assertEqual(glossary_path(), Path(tmp) / "glossary.txt")
            (Path(tmp) / "glossary.txt").write_text(SAMPLE, encoding="utf-8")
            self.assertEqual(glossary_words(load_glossary()), ["Desch", "De Heus", "RAGAS"])


class GlossaryPromptTests(unittest.TestCase):
    def setUp(self):
        self.glossary = parse_glossary(SAMPLE)

    def test_summary_prompt_gets_words_and_notes(self):
        text = build_meeting_context(synthetic_event(), ["Bram Spreker"], glossary=self.glossary).render(4000)
        self.assertIn("the user's glossary", text)
        self.assertIn('- Desch: Desch Plantpak, client in Waalwijk, often heard as "Dash"', text)
        self.assertIn("- RAGAS", text)
        self.assertIn("Do not add a term the transcript does not support", text)
        # The glossary sits before the invitation text.
        self.assertLess(text.index("Glossary ("), text.index("Invitation / agenda"))

    def test_no_glossary_leaves_the_block_unchanged(self):
        with_none = build_meeting_context(synthetic_event(), ["Bram Spreker"]).render(4000)
        self.assertNotIn("Glossary", with_none)
        self.assertIn("(from the calendar invitation and the confirmed speakers)", with_none)

    def test_glossary_alone_is_enough_for_a_context(self):
        ctx = build_meeting_context(None, [], None, glossary=self.glossary)
        self.assertIsNotNone(ctx)
        self.assertIn("- De Heus: animal feed client", ctx.render(2000))

    def test_glossary_never_takes_more_than_half_the_budget(self):
        big = [GlossaryEntry(f"Term{i}", "x" * 150) for i in range(40)]
        ctx = build_meeting_context(synthetic_event(), glossary=big)
        text = ctx.render(1000)
        self.assertLessEqual(len(text), 1000)
        glossary_part = text[text.index("Glossary ("):]
        self.assertLessEqual(len(glossary_part.split("\nInvitation")[0]), 500)

    def test_tight_budget_drops_the_glossary_not_the_names(self):
        ctx = build_meeting_context(synthetic_event(), ["Bram Spreker"], glossary=self.glossary)
        text = ctx.render(560)
        self.assertLessEqual(len(text), 560)
        self.assertIn("Title: Q4 roadmap review", text)
        self.assertIn("Speakers identified in the recording: Bram Spreker", text)

    def test_speech_prompt_has_words_but_not_notes_before_names(self):
        prompt = build_meeting_context(synthetic_event(), glossary=self.glossary).vocabulary_prompt()
        self.assertEqual(prompt, "Q4 roadmap review. Desch, De Heus, RAGAS, Sam Recorder, Anna de Vries.")
        self.assertNotIn("Waalwijk", prompt)

    def test_speech_prompt_without_calendar_and_with_a_tight_budget(self):
        ctx = build_meeting_context(None, [], None, glossary=self.glossary)
        self.assertEqual(ctx.vocabulary_prompt(), "Desch, De Heus, RAGAS.")
        short = ctx.vocabulary_prompt(14)
        self.assertLessEqual(len(short), 14)
        self.assertTrue(short.startswith("Desch"))

    def test_speech_prompt_does_not_repeat_a_name_that_is_also_a_glossary_word(self):
        entries = [GlossaryEntry("Anna de Vries", "")]
        prompt = build_meeting_context(synthetic_event(), glossary=entries).vocabulary_prompt()
        self.assertEqual(prompt.count("Anna de Vries"), 1)

    def test_map_step_line_lists_words_only_within_its_budget(self):
        ctx = build_meeting_context(synthetic_event(), ["Bram Spreker"], glossary=self.glossary)
        line = ctx.names_line(400)
        self.assertIn("Glossary: Desch, De Heus, RAGAS.", line)
        self.assertNotIn("Waalwijk", line)
        self.assertLessEqual(len(ctx.names_line(120)), 120)

    def test_map_line_unchanged_without_glossary(self):
        ctx = build_meeting_context(synthetic_event(), ["Bram Spreker"])
        self.assertNotIn("Glossary", ctx.names_line(400))


class NoteContextGlossaryTests(unittest.TestCase):
    """simple_recorder._meeting_context_for_note picks the file up from the user data dir."""

    def test_context_carries_the_users_glossary(self):
        with tempfile.TemporaryDirectory() as tmp, \
                mock.patch.dict("os.environ", {"STENOAI_USER_DATA_DIR": tmp}), \
                mock.patch("src.config.get_config") as get_config:
            get_config.return_value.get_person_profiles.return_value = []
            (Path(tmp) / "glossary.txt").write_text(SAMPLE, encoding="utf-8")
            ctx = _meeting_context_for_note(Path(tmp) / "imported_summary.md")
        self.assertIsNotNone(ctx)  # a glossary alone is worth passing on
        self.assertEqual(glossary_words(ctx.glossary), ["Desch", "De Heus", "RAGAS"])


if __name__ == "__main__":
    unittest.main()
