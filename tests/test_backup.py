import json
import os
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

import src.config as config_mod
from src import backup


class _Home:
    """An isolated user-data dir with a fresh Config singleton."""

    def __init__(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)

    def __enter__(self):
        self._env = mock.patch.dict(os.environ, {"STENOAI_USER_DATA_DIR": str(self.root)})
        self._env.start()
        self._cfg = mock.patch.object(config_mod, "_config_instance", None)
        self._cfg.start()
        return self

    def __exit__(self, *exc):
        self._cfg.stop()
        self._env.stop()
        self.tmp.cleanup()

    def write(self, rel, text):
        p = self.root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
        return p


def _seed(home, tag="a"):
    home.write(f"output/m_{tag}_summary.md", f"---\ntitle: \"Meeting {tag}\"\n---\nSummary {tag}")
    home.write(f"output/m_{tag}_speakers.json", "{}")
    home.write(f"transcripts/m_{tag}_transcript.txt", f"[00:00] [You] hello {tag}")
    home.write(f"recordings/m_{tag}.wav", "RIFF....")
    home.write("folders.json", json.dumps({"folders": [{"id": f"f-{tag}", "name": f"Folder {tag}", "order": 0}]}))
    home.write("chat_sessions_v2.json", json.dumps({"sessions": [
        {"id": f"c-{tag}", "title": tag, "summaryFile": f"/Users/someone/elsewhere/output/m_{tag}_summary.md"}]}))
    home.write("wordlist.txt", f"Desch\nWord{tag}\n")
    cfg = config_mod.get_config()
    cfg._config["custom_templates"] = [{"id": f"t-{tag}", "name": f"Tmpl {tag}", "icon": "doc",
                                        "prompt": "Summarise.", "language": "auto", "format": "markdown"}]
    cfg._save()


class BackupRoundTripTests(unittest.TestCase):
    def test_export_then_restore_into_an_empty_install(self):
        with tempfile.TemporaryDirectory() as out:
            zip_path = Path(out) / "steno.zip"
            with _Home() as home:
                _seed(home)
                home.write("config.json.lock", "")
                manifest = backup.export_backup(zip_path, app_version="1.2.3")
                self.assertEqual(manifest["notes"], 1)
                self.assertTrue(manifest["includes_recordings"])
            with zipfile.ZipFile(zip_path) as z:
                names = set(z.namelist())
            self.assertIn("output/m_a_summary.md", names)
            self.assertIn("recordings/m_a.wav", names)
            self.assertNotIn("config.json", names)  # settings and keys stay on the computer
            self.assertNotIn("output/m_a_speakers.json", names)  # voice embeddings too
            self.assertFalse(any(n.endswith(".lock") for n in names))

            with _Home() as fresh:
                result = backup.import_backup(zip_path)
                self.assertEqual(result["notes_added"], 1)
                self.assertEqual(result["folders_added"], 1)
                self.assertEqual(result["chats_added"], 1)
                self.assertEqual(result["words_added"], 2)
                self.assertEqual(result["templates_added"], 1)
                self.assertEqual((fresh.root / "transcripts/m_a_transcript.txt").read_text(), "[00:00] [You] hello a")
                self.assertTrue((fresh.root / "recordings/m_a.wav").exists())
                chat = json.loads((fresh.root / "chat_sessions_v2.json").read_text())["sessions"][0]
                self.assertEqual(chat["summaryFile"], str(fresh.root / "output" / "m_a_summary.md"))
                ids = [t["id"] for t in config_mod.get_config()._config["custom_templates"]]
                self.assertIn("t-a", ids)

    def test_restore_adds_only_what_is_missing_and_never_overwrites(self):
        with tempfile.TemporaryDirectory() as out:
            zip_path = Path(out) / "steno.zip"
            with _Home() as home:
                _seed(home, "a")
                home.write("output/m_b_summary.md", "from backup")
                backup.export_backup(zip_path)
            with _Home() as here:
                _seed(here, "b")
                here.write("output/m_b_summary.md", "edited here")
                result = backup.import_backup(zip_path)
                self.assertEqual((here.root / "output/m_b_summary.md").read_text(), "edited here")
                self.assertEqual(result["notes_added"], 1)
                self.assertGreaterEqual(result["files_skipped"], 1)
                folders = json.loads((here.root / "folders.json").read_text())["folders"]
                self.assertEqual({f["id"] for f in folders}, {"f-a", "f-b"})
                words = (here.root / "wordlist.txt").read_text().splitlines()
                self.assertEqual(words.count("Desch"), 1)
                self.assertIn("Worda", words)
                again = backup.import_backup(zip_path)
                self.assertEqual((again["notes_added"], again["files_added"], again["folders_added"],
                                  again["chats_added"], again["words_added"], again["templates_added"]),
                                 (0, 0, 0, 0, 0, 0))

    def test_an_ancient_file_date_does_not_fail_the_backup(self):
        with tempfile.TemporaryDirectory() as out, _Home() as home:
            _seed(home)
            os.utime(home.root / "recordings/m_a.wav", (0, 0))
            zip_path = Path(out) / "steno.zip"
            self.assertEqual(backup.export_backup(zip_path)["notes"], 1)
            with zipfile.ZipFile(zip_path) as z:
                self.assertIn("recordings/m_a.wav", z.namelist())

    def test_a_failing_merge_still_reports_the_restored_notes(self):
        with tempfile.TemporaryDirectory() as out:
            zip_path = Path(out) / "steno.zip"
            with _Home() as home:
                _seed(home)
                backup.export_backup(zip_path)
            with _Home() as fresh, mock.patch.object(backup, "_merge_wordlist", side_effect=OSError("boom")):
                result = backup.import_backup(zip_path)
                self.assertEqual(result["notes_added"], 1)
                self.assertEqual(result["words_added"], 0)
                self.assertTrue((fresh.root / "output/m_a_summary.md").exists())

    def test_without_recordings(self):
        with tempfile.TemporaryDirectory() as out, _Home() as home:
            _seed(home)
            zip_path = Path(out) / "steno.zip"
            backup.export_backup(zip_path, include_recordings=False)
            with zipfile.ZipFile(zip_path) as z:
                self.assertFalse(any(n.startswith("recordings/") for n in z.namelist()))
            est = backup.estimate()
            self.assertEqual(est["notes"], 1)
            self.assertGreater(est["recordings_bytes"], 0)


class BackupRejectionTests(unittest.TestCase):
    def _zip(self, out, members, manifest=None):
        p = Path(out) / "bad.zip"
        with zipfile.ZipFile(p, "w") as z:
            z.writestr("manifest.json", json.dumps(manifest or {"format": 1, "app": "stenoai"}))
            for name, data in members.items():
                z.writestr(name, data)
        return p

    def test_a_manifest_that_is_not_an_object_is_not_a_backup(self):
        with tempfile.TemporaryDirectory() as out, _Home():
            p = Path(out) / "list.zip"
            with zipfile.ZipFile(p, "w") as z:
                z.writestr("manifest.json", "[]")
            with self.assertRaises(backup.BackupError) as ctx:
                backup.import_backup(p)
            self.assertEqual(ctx.exception.code, "invalid")

    def test_path_escapes_are_refused_before_anything_is_written(self):
        for evil in ("../escape.txt", "output/../../escape.txt", "/etc/x", "config.json", "models/x.bin"):
            with self.subTest(evil=evil), tempfile.TemporaryDirectory() as out, _Home() as home:
                p = self._zip(out, {"output/ok_summary.md": "ok", evil: "x"})
                with self.assertRaises(backup.BackupError) as ctx:
                    backup.import_backup(p)
                self.assertEqual(ctx.exception.code, "invalid")
                self.assertFalse((home.root / "output/ok_summary.md").exists())

    def test_not_a_backup_and_newer_format(self):
        with tempfile.TemporaryDirectory() as out, _Home():
            plain = Path(out) / "x.zip"
            with zipfile.ZipFile(plain, "w") as z:
                z.writestr("hello.txt", "hi")
            with self.assertRaises(backup.BackupError) as ctx:
                backup.import_backup(plain)
            self.assertEqual(ctx.exception.code, "invalid")
            newer = self._zip(out, {}, {"format": 99, "app": "stenoai"})
            with self.assertRaises(backup.BackupError) as ctx:
                backup.import_backup(newer)
            self.assertEqual(ctx.exception.code, "newer")
            text = Path(out) / "t.zip"
            text.write_text("not a zip")
            with self.assertRaises(backup.BackupError):
                backup.import_backup(text)


if __name__ == "__main__":
    unittest.main()
