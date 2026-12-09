"""User word list: parsing, and how it reaches the speech prompt and the summary prompt."""

import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from simple_recorder import _meeting_context_for_note
from src.wordlist import (
    WordlistEntry,
    MAX_ENTRIES,
    wordlist_path,
    wordlist_words,
    load_wordlist,
    parse_wordlist,
)
from src.meeting_context import build_meeting_context
from tests.test_meeting_context import synthetic_event

SAMPLE = """# clients
Desch: Desch Plantpak, client in Waalwijk, often heard as "Dash"
De Heus: animal feed client, heard as "de hose"

RAGAS
"""


class ParseWordlistTests(unittest.TestCase):
    def test_word_note_pairs_and_bare_words(self):
        entries = parse_wordlist(SAMPLE)
        self.assertEqual(wordlist_words(entries), ["Desch", "De Heus", "RAGAS"])
        self.assertEqual(entries[0].note, 'Desch Plantpak, client in Waalwijk, often heard as "Dash"')
        self.assertEqual(entries[2], WordlistEntry("RAGAS", ""))

    def test_comments_blank_lines_and_empty_words_are_skipped(self):
        self.assertEqual(parse_wordlist("# c\n\n   \n: only a note\nWord\n"), [WordlistEntry("Word", "")])

    def test_note_may_contain_colons(self):
        entry = parse_wordlist("Weave: ACI Weave, platform: heard as Beef")[0]
        self.assertEqual(entry.word, "Weave")
        self.assertEqual(entry.note, "ACI Weave, platform: heard as Beef")

    def test_duplicate_word_keeps_the_first_in_any_case(self):
        entries = parse_wordlist("Desch: first\ndesch: second\n")
        self.assertEqual(entries, [WordlistEntry("Desch", "first")])

    def test_bom_and_whitespace(self):
        self.assertEqual(parse_wordlist("﻿  De   Heus  :  feed   client \n"),
                         [WordlistEntry("De Heus", "feed client")])

    def test_entry_count_is_capped(self):
        text = "\n".join(f"Word{i}" for i in range(MAX_ENTRIES + 50))
        self.assertEqual(len(parse_wordlist(text)), MAX_ENTRIES)


class LoadWordlistTests(unittest.TestCase):
    def test_missing_file_is_empty(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(load_wordlist(Path(tmp) / "wordlist.txt"), [])

    def test_unreadable_file_is_empty_not_an_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "wordlist.txt"
            path.write_bytes(b"\xff\xfe\x00bad")
            self.assertEqual(load_wordlist(path), [])

    def test_default_path_follows_the_user_data_dir(self):
        with tempfile.TemporaryDirectory() as tmp, \
                mock.patch.dict("os.environ", {"STENOAI_USER_DATA_DIR": tmp}):
            self.assertEqual(wordlist_path(), Path(tmp) / "wordlist.txt")
            (Path(tmp) / "wordlist.txt").write_text(SAMPLE, encoding="utf-8")
            self.assertEqual(wordlist_words(load_wordlist()), ["Desch", "De Heus", "RAGAS"])


class WordlistPromptTests(unittest.TestCase):
    def setUp(self):
        self.wordlist = parse_wordlist(SAMPLE)

    def test_summary_prompt_gets_words_and_notes(self):
        text = build_meeting_context(synthetic_event(), ["Bram Spreker"], wordlist=self.wordlist).render(4000)
        self.assertIn("the user's word list", text)
        self.assertIn('- Desch: Desch Plantpak, client in Waalwijk, often heard as "Dash"', text)
        self.assertIn("- RAGAS", text)
        self.assertIn("Do not add a term the transcript does not support", text)
        # The wordlist sits before the invitation text.
        self.assertLess(text.index("Word list ("), text.index("Invitation / agenda"))

    def test_no_wordlist_leaves_the_block_unchanged(self):
        with_none = build_meeting_context(synthetic_event(), ["Bram Spreker"]).render(4000)
        self.assertNotIn("Word list", with_none)
        self.assertIn("(from the calendar invitation and the confirmed speakers)", with_none)

    def test_wordlist_alone_is_enough_for_a_context(self):
        ctx = build_meeting_context(None, [], None, wordlist=self.wordlist)
        self.assertIsNotNone(ctx)
        self.assertIn("- De Heus: animal feed client", ctx.render(2000))

    def test_wordlist_never_takes_more_than_half_the_budget(self):
        big = [WordlistEntry(f"Term{i}", "x" * 150) for i in range(40)]
        ctx = build_meeting_context(synthetic_event(), wordlist=big)
        text = ctx.render(1000)
        self.assertLessEqual(len(text), 1000)
        wordlist_part = text[text.index("Word list ("):]
        self.assertLessEqual(len(wordlist_part.split("\nInvitation")[0]), 500)

    def test_tight_budget_drops_the_wordlist_not_the_names(self):
        ctx = build_meeting_context(synthetic_event(), ["Bram Spreker"], wordlist=self.wordlist)
        text = ctx.render(560)
        self.assertLessEqual(len(text), 560)
        self.assertIn("Title: Q4 roadmap review", text)
        self.assertIn("Speakers identified in the recording: Bram Spreker", text)

    def test_speech_prompt_has_words_but_not_notes_before_names(self):
        prompt = build_meeting_context(synthetic_event(), wordlist=self.wordlist).vocabulary_prompt()
        self.assertEqual(prompt, "Q4 roadmap review. Desch, De Heus, RAGAS, Sam Recorder, Anna de Vries.")
        self.assertNotIn("Waalwijk", prompt)

    def test_speech_prompt_without_calendar_and_with_a_tight_budget(self):
        ctx = build_meeting_context(None, [], None, wordlist=self.wordlist)
        self.assertEqual(ctx.vocabulary_prompt(), "Desch, De Heus, RAGAS.")
        short = ctx.vocabulary_prompt(14)
        self.assertLessEqual(len(short), 14)
        self.assertTrue(short.startswith("Desch"))

    def test_speech_prompt_does_not_repeat_a_name_that_is_also_a_wordlist_word(self):
        entries = [WordlistEntry("Anna de Vries", "")]
        prompt = build_meeting_context(synthetic_event(), wordlist=entries).vocabulary_prompt()
        self.assertEqual(prompt.count("Anna de Vries"), 1)

    def test_map_step_line_lists_words_only_within_its_budget(self):
        ctx = build_meeting_context(synthetic_event(), ["Bram Spreker"], wordlist=self.wordlist)
        line = ctx.names_line(400)
        self.assertIn("Word list: Desch, De Heus, RAGAS.", line)
        self.assertNotIn("Waalwijk", line)
        self.assertLessEqual(len(ctx.names_line(120)), 120)

    def test_map_line_unchanged_without_wordlist(self):
        ctx = build_meeting_context(synthetic_event(), ["Bram Spreker"])
        self.assertNotIn("Word list", ctx.names_line(400))


class KnownPeopleTests(unittest.TestCase):
    PEOPLE = ["Jettie Boersma", "Matthijs Stam", "Bram Spreker"]

    def test_people_alone_make_a_context_and_reach_the_summary_prompt(self):
        ctx = build_meeting_context(None, [], None, people=self.PEOPLE)
        self.assertIsNotNone(ctx)
        text = ctx.render(2000)
        self.assertIn("People the user knows", text)
        self.assertIn("Jettie Boersma, Matthijs Stam, Bram Spreker", text)
        self.assertNotIn("Word list (", text)

    def test_people_come_after_the_users_own_words(self):
        ctx = build_meeting_context(None, [], None, wordlist=parse_wordlist(SAMPLE), people=self.PEOPLE)
        text = ctx.render(3000)
        self.assertLess(text.index("- RAGAS"), text.index("People the user knows"))

    def test_speech_prompt_lists_people_last_and_without_repeats(self):
        ctx = build_meeting_context(synthetic_event(), ["Bram Spreker"], people=self.PEOPLE + ["Anna de Vries"],
                                    wordlist=parse_wordlist(SAMPLE))
        prompt = ctx.vocabulary_prompt(400)
        self.assertEqual(prompt.count("Anna de Vries"), 1)
        self.assertEqual(prompt.count("Bram Spreker"), 1)
        self.assertLess(prompt.index("Anna de Vries"), prompt.index("Jettie Boersma"))
        self.assertLess(prompt.index("RAGAS"), prompt.index("Jettie Boersma"))

    def test_a_short_speech_prompt_keeps_meeting_names_over_other_people(self):
        ctx = build_meeting_context(synthetic_event(), people=["Zed Unrelated"])
        self.assertNotIn("Zed", ctx.vocabulary_prompt(46))
        self.assertIn("Sam Recorder", ctx.vocabulary_prompt(46))

    def test_people_are_capped(self):
        ctx = build_meeting_context(None, [], None, people=[f"Person {i}" for i in range(500)])
        self.assertEqual(len(ctx.people), 60)

    def test_email_like_names_stay_out_of_the_speech_prompt(self):
        ctx = build_meeting_context(None, [], None, people=["anna@example.com", "Piet Jansen"])
        self.assertEqual(ctx.vocabulary_prompt(), "Piet Jansen.")


class NoteContextWordlistTests(unittest.TestCase):
    """simple_recorder._meeting_context_for_note picks the file up from the user data dir."""

    def test_context_carries_the_users_wordlist(self):
        with tempfile.TemporaryDirectory() as tmp, \
                mock.patch.dict("os.environ", {"STENOAI_USER_DATA_DIR": tmp}), \
                mock.patch("src.config.get_config") as get_config:
            get_config.return_value.get_person_profiles.return_value = []
            (Path(tmp) / "wordlist.txt").write_text(SAMPLE, encoding="utf-8")
            ctx = _meeting_context_for_note(Path(tmp) / "imported_summary.md")
        self.assertIsNotNone(ctx)  # a word list alone is worth passing on
        self.assertEqual(wordlist_words(ctx.wordlist), ["Desch", "De Heus", "RAGAS"])


if __name__ == "__main__":
    unittest.main()


class SpellWordsTests(unittest.TestCase):
    """src.wordlist.spell_words: the transcript spelling pass (ported from Yogurt)."""

    def spell(self, text, *words):
        from src.wordlist import spell_words
        return spell_words(text, list(words))

    def test_any_case_becomes_the_listed_spelling(self):
        self.assertEqual(self.spell("we use posthog and POSTHOG", "PostHog"), "we use PostHog and PostHog")

    def test_a_word_heard_split_by_a_space_or_hyphen(self):
        self.assertEqual(self.spell("the post hog and open-ai teams", "PostHog", "OpenAI"),
                         "the PostHog and OpenAI teams")

    def test_short_words_only_match_whole_words(self):
        self.assertEqual(self.spell("she said ai is fine", "AI"), "she said AI is fine")
        self.assertEqual(self.spell("said", "AI"), "said")

    def test_long_words_may_be_one_letter_off_with_the_same_first_letter(self):
        self.assertEqual(self.spell("Frigate shipped it", "Frigade"), "Frigade shipped it")
        self.assertEqual(self.spell("post hoc numbers", "PostHog"), "PostHog numbers")

    def test_fuzzy_never_changes_the_first_letter_or_short_words(self):
        self.assertEqual(self.spell("Brigade shipped it", "Frigade"), "Brigade shipped it")
        self.assertEqual(self.spell("Dash called", "Desch"), "Dash called")

    def test_two_letters_off_is_left_alone(self):
        self.assertEqual(self.spell("Frigateer", "Frigade"), "Frigateer")

    def test_idempotent_with_a_word_that_extends_another(self):
        once = self.spell("Steno AI and steno", "Steno AI")
        self.assertEqual(once, "Steno AI and steno")
        self.assertEqual(self.spell(once, "Steno AI"), once)

    def test_speaker_labels_and_punctuation_survive(self):
        text = "[You] I asked post hog.\n[Speaker 2] Posthog, yes!"
        self.assertEqual(self.spell(text, "PostHog"), "[You] I asked PostHog.\n[Speaker 2] PostHog, yes!")

    def test_no_words_or_no_text_is_a_no_op(self):
        self.assertEqual(self.spell("hello"), "hello")
        self.assertEqual(self.spell("", "PostHog"), "")

    def test_regex_characters_in_a_word_are_literal(self):
        self.assertEqual(self.spell("we ship c++ today", "C++"), "we ship C++ today")


class TranscriptSpellingWiringTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.env = mock.patch.dict(os.environ, {"STENOAI_USER_DATA_DIR": self.tmp.name})
        self.env.start()
        self.addCleanup(self.env.stop)

    def test_applied_to_both_texts_when_a_list_exists(self):
        from simple_recorder import _apply_wordlist_spelling
        Path(self.tmp.name, "wordlist.txt").write_text("PostHog: analytics\n", encoding="utf-8")
        self.assertEqual(_apply_wordlist_spelling("post hog", "[You] posthog"), ("PostHog", "[You] PostHog"))

    def test_no_list_returns_the_texts_unchanged(self):
        from simple_recorder import _apply_wordlist_spelling
        self.assertEqual(_apply_wordlist_spelling("post hog", None), ("post hog", None))

    def test_raw_sidecar_written_only_when_changed_and_removed_when_stale(self):
        from simple_recorder import MeetingPipeline
        transcript = Path(self.tmp.name, "m_transcript.txt")
        raw = Path(self.tmp.name, "m_transcript_raw.txt")
        MeetingPipeline._write_raw_transcript_if_changed(transcript, "post hog", "PostHog")
        self.assertEqual(raw.read_text(encoding="utf-8"), "post hog")
        MeetingPipeline._write_raw_transcript_if_changed(transcript, "same", "same")
        self.assertFalse(raw.exists())
