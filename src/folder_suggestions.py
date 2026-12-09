"""Suggest a folder for a new note.

After a note's summary is written, the summary model picks the best fit from
the user's own folders, or none. The pick is only a suggestion: it is kept in
``<stem>_folder_suggestion.json`` next to the note, the note shows it, and
filing waits for the user's click (or a dismissal, which deletes the file).
Idea from Yogurt (FrigadeHQ/yogurt, app/src/main/folderSuggestions.ts, MIT).

Never raises: a suggestion is never a reason to fail or delay a note for long.
"""

from __future__ import annotations

import json
import logging
import re
from pathlib import Path
from typing import Optional

logger = logging.getLogger(__name__)

MAX_FOLDERS = 40
SUMMARY_CHARS = 3000
SIDECAR_SUFFIX = "_folder_suggestion.json"


def sidecar_path(summary_path) -> Path:
    """``<stem>_folder_suggestion.json`` next to ``<stem>_summary.md``."""
    p = Path(summary_path)
    name = p.name
    stem = p.stem
    for suffix in ("_summary.md", "_summary.json"):
        if name.endswith(suffix):
            stem = name[:-len(suffix)]
            break
    return p.with_name(f"{stem}{SIDECAR_SUFFIX}")


def build_prompt(title: str, summary: str, folders: list) -> str:
    lines = [f"{i}. {f['name']}" for i, f in enumerate(folders, start=1)]
    return (
        "The user keeps meeting notes in folders. Pick the ONE folder this meeting "
        "belongs in, or none if no folder clearly fits. Only pick a folder when the "
        "meeting is plainly about what the folder's name says.\n\n"
        "FOLDERS:\n" + "\n".join(lines) + "\n\n"
        f"MEETING TITLE: {title.strip() or '(untitled)'}\n\n"
        f"MEETING SUMMARY:\n{summary.strip()[:SUMMARY_CHARS]}\n\n"
        "Answer with the folder's number only, or 0 for none.\n\nANSWER:"
    )


_THINK = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)


def parse_choice(text: str, folders: list) -> Optional[dict]:
    """The chosen folder, or None for "none" and anything unclear."""
    if not text:
        return None
    answer = _THINK.sub("", text).strip()
    lines = [ln.strip() for ln in answer.splitlines() if ln.strip()]
    if not lines:
        return None
    last = lines[-1]
    m = re.search(r"\b(\d{1,3})\b", last)
    if m:
        n = int(m.group(1))
        return folders[n - 1] if 1 <= n <= len(folders) else None
    # A model that answered with the name instead of the number.
    by_name = {f["name"].casefold(): f for f in folders}
    return by_name.get(last.strip(" .*_`\"'").casefold())


def suggest_folder(summarizer, title: str, summary: str, folders: list) -> Optional[dict]:
    """``{"id", "name"}`` of the folder the model picks, or None."""
    folders = [f for f in (folders or []) if isinstance(f, dict) and f.get("id") and f.get("name")][:MAX_FOLDERS]
    if not folders or not (summary or "").strip():
        return None
    try:
        reply = summarizer.short_completion(build_prompt(title, summary, folders), timeout_seconds=30)
    except Exception as e:
        logger.warning(f"Folder suggestion skipped: {type(e).__name__}")
        return None
    folder = parse_choice(reply, folders)
    return {"id": folder["id"], "name": folder["name"]} if folder else None


def suggest_and_store(summarizer, summary_path, title: str, summary: str, folders: list) -> Optional[dict]:
    """Suggest a folder and keep it next to the note. Returns the suggestion."""
    try:
        suggestion = suggest_folder(summarizer, title, summary, folders)
        target = sidecar_path(summary_path)
        if suggestion:
            from src.config import _atomic_write_json
            _atomic_write_json(target, {"folder_id": suggestion["id"], "folder_name": suggestion["name"]})
        elif target.exists():
            target.unlink()
        return suggestion
    except Exception as e:
        logger.warning(f"Folder suggestion not kept: {type(e).__name__}")
        return None


def load_suggestion(summary_path) -> Optional[dict]:
    try:
        data = json.loads(sidecar_path(summary_path).read_text(encoding="utf-8"))
        return data if isinstance(data, dict) and data.get("folder_id") else None
    except (OSError, ValueError):
        return None
