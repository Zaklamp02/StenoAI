import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import src.config as config_mod
from src import mcp_server as m

NOTE = """---
title: "Budget sync"
date: "2026-12-01T10:00:00"
duration_seconds: 1800
folders: []
---

## Overview

We agreed the Q1 budget.

## Transcript

[00:00] [You] The budget for Desch is fine.

## User Notes

Call Anna back.
"""


def _parse(path):
    from simple_recorder import _parse_meeting_markdown
    return _parse_meeting_markdown(path)


class McpServerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.env = mock.patch.dict(os.environ, {"STENOAI_USER_DATA_DIR": str(root)})
        self.env.start()
        self.cfg = mock.patch.object(config_mod, "_config_instance", None)
        self.cfg.start()
        self.out = root / "output"
        self.out.mkdir()
        (self.out / "m1_summary.md").write_text(NOTE, encoding="utf-8")
        (self.out / "m2_summary.json").write_text(json.dumps({
            "session_info": {"name": "Hiring plan", "processed_at": "2026-11-01T09:00:00"},
            "summary": "Two roles.", "key_points": ["Hire in Q1"], "transcript": "we hire"}), encoding="utf-8")
        self.settings = {"enabled": True, "allow_changes": False}
        self.server = m.Server(m.Notes(self.out, _parse), lambda: dict(self.settings))

    def tearDown(self):
        self.cfg.stop()
        self.env.stop()
        self.tmp.cleanup()

    def call(self, name, args=None):
        res = self.server.handle({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                                  "params": {"name": name, "arguments": args or {}}})["result"]
        return res, (res.get("structuredContent") if not res["isError"] else res["content"][0]["text"])

    def test_initialize_and_notifications(self):
        r = self.server.handle({"jsonrpc": "2.0", "id": 0, "method": "initialize",
                                "params": {"protocolVersion": "2024-11-05"}})
        self.assertEqual(r["result"]["protocolVersion"], "2024-11-05")
        self.assertIn("tools", r["result"]["capabilities"])
        self.assertIsNone(self.server.handle({"jsonrpc": "2.0", "method": "notifications/initialized"}))
        self.assertEqual(self.server.handle({"jsonrpc": "2.0", "id": 9, "method": "nope"})["error"]["code"], -32601)

    def test_off_gives_nothing(self):
        self.settings["enabled"] = False
        res, text = self.call("get_note", {"id": "m1"})
        self.assertTrue(res["isError"])
        self.assertIn("Settings", text)
        self.assertNotIn("budget", text.lower())

    def test_list_newest_first_and_filters(self):
        _, out = self.call("list_notes")
        self.assertEqual([n["id"] for n in out["notes"]], ["m1", "m2"])
        self.assertEqual(out["notes"][0]["duration_minutes"], 30)
        _, out = self.call("list_notes", {"since": "2026-11-15"})
        self.assertEqual([n["id"] for n in out["notes"]], ["m1"])
        _, out = self.call("list_notes", {"query": "hiring"})
        self.assertEqual([n["id"] for n in out["notes"]], ["m2"])

    def test_get_note_parts(self):
        _, out = self.call("get_note", {"id": "m1", "part": "transcript"})
        self.assertIn("Desch is fine", out["text"])
        self.assertNotIn("Q1 budget", out["text"])
        _, out = self.call("get_note", {"id": "m1", "part": "my_notes"})
        self.assertIn("Call Anna back", out["text"])
        _, out = self.call("get_note", {"id": "m2"})
        self.assertIn("Hire in Q1", out["text"])

    def test_search(self):
        _, out = self.call("search_notes", {"text": "DESCH"})
        self.assertEqual([(h["id"], h["found_in"]) for h in out["results"]], [("m1", "transcript")])

    def test_bad_ids_are_refused(self):
        for bad in ("../config", "/etc/passwd", "m1/../m2", "nope", 5):
            res, _ = self.call("get_note", {"id": bad})
            self.assertTrue(res["isError"], bad)

    def test_changes_need_their_own_switch(self):
        tools = self.server.handle({"jsonrpc": "2.0", "id": 1, "method": "tools/list"})["result"]["tools"]
        self.assertNotIn("rename_note", [t["name"] for t in tools])
        self.assertTrue(all("run" not in t for t in tools))
        res, _ = self.call("rename_note", {"id": "m1", "title": "New"})
        self.assertTrue(res["isError"])
        self.assertIn('title: "Budget sync"', (self.out / "m1_summary.md").read_text())

    def test_rename_and_file_when_allowed(self):
        self.settings["allow_changes"] = True
        _, out = self.call("rename_note", {"id": "m1", "title": 'Budget "final"'})
        self.assertTrue(out["renamed"])
        text = (self.out / "m1_summary.md").read_text()
        self.assertIn('title: "Budget \\"final\\""', text)
        self.assertIn("Call Anna back.", text)
        self.assertEqual(_parse(self.out / "m1_summary.md")["session_info"]["name"], 'Budget "final"')
        from src.folders import get_folders_manager
        folder = get_folders_manager().create_folder("Finance")
        _, out = self.call("move_note_to_folder", {"id": "m1", "folder": "finance"})
        self.assertEqual(out["folder"], "Finance")
        self.assertEqual(_parse(self.out / "m1_summary.md")["folders"], [folder["id"]])
        _, out = self.call("move_note_to_folder", {"id": "m1", "folder": ""})
        self.assertEqual(_parse(self.out / "m1_summary.md")["folders"], [])
        res, _ = self.call("move_note_to_folder", {"id": "m1", "folder": "Nope"})
        self.assertTrue(res["isError"])

    def test_a_title_can_never_break_the_frontmatter(self):
        self.settings["allow_changes"] = True
        _, out = self.call("rename_note", {"id": "m1", "title": "Plan --- status\x00\nnext"})
        self.assertEqual(out["title"], "Plan \u2013 status next")
        parsed = _parse(self.out / "m1_summary.md")
        self.assertEqual(parsed["session_info"]["name"], "Plan \u2013 status next")
        self.assertIn("Call Anna back.", (self.out / "m1_summary.md").read_text())
        res, _ = self.call("rename_note", {"id": "m1", "title": "\x00\x01"})
        self.assertTrue(res["isError"])

    def test_stdio_loop_writes_only_replies(self):
        lines = "\n".join([
            json.dumps({"jsonrpc": "2.0", "id": 1, "method": "ping"}),
            json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}),
            "not json",
        ]) + "\n"
        out = io.StringIO()
        m.serve(self.server, stdin=io.StringIO(lines), stdout=out)
        replies = [json.loads(ln) for ln in out.getvalue().splitlines()]
        self.assertEqual(replies[0], {"jsonrpc": "2.0", "id": 1, "result": {}})
        self.assertEqual(replies[1]["error"]["code"], -32700)
        self.assertEqual(len(replies), 2)


class McpSettingsTests(unittest.TestCase):
    def test_off_by_default_and_changes_follow_access(self):
        with tempfile.TemporaryDirectory() as d, mock.patch.dict(os.environ, {"STENOAI_USER_DATA_DIR": d}), \
                mock.patch.object(config_mod, "_config_instance", None):
            cfg = config_mod.get_config()
            self.assertEqual(cfg.get_mcp_settings(), {"enabled": False, "allow_changes": False})
            cfg.set_mcp_settings(allow_changes=True)
            self.assertEqual(cfg.get_mcp_settings()["allow_changes"], False)
            cfg.set_mcp_settings(enabled=True, allow_changes=True)
            self.assertEqual(cfg.get_mcp_settings(), {"enabled": True, "allow_changes": True})
            cfg.set_mcp_settings(enabled=False)
            cfg.set_mcp_settings(enabled=True)
            self.assertEqual(cfg.get_mcp_settings()["allow_changes"], False)


if __name__ == "__main__":
    unittest.main()
