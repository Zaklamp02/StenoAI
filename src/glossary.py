# src/glossary.py
"""A user glossary of words that speech recognition tends to get wrong.

One plain-text file in the user data directory, one entry per line::

    Desch: Desch Plantpak, client in Waalwijk, often heard as "Dash"
    De Heus: animal feed client, heard as "de hose"
    RAGAS

``Word: note``. The note is optional and free text. Lines starting with ``#``
and blank lines are ignored.

How an entry is used:

* the word alone goes into the speech-to-text prompt, for engines that take one
  (Whisper-style ``initial_prompt``, OpenAI-compatible transcription). Engines
  without a prompt hook ignore it;
* the word and its note go into the summary prompt, so the model can work out
  what a misheard word meant.

The transcript itself is never rewritten. The file lives outside the
repository because it usually holds client and colleague names.

Pure apart from reading the file, and never raises: a summary or a transcription
must not fail over an optional glossary.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Optional

logger = logging.getLogger(__name__)

GLOSSARY_FILENAME = "glossary.txt"

# Keep a runaway file from crowding a prompt; the prompts also have their own
# character budgets, applied at render time.
MAX_ENTRIES = 200
MAX_WORD_CHARS = 80
MAX_NOTE_CHARS = 200


@dataclass(frozen=True)
class GlossaryEntry:
    word: str
    note: str = ""


def glossary_path() -> Path:
    """``<user data dir>/glossary.txt`` (honours STENOAI_USER_DATA_DIR)."""
    from src.config import get_user_data_dir
    return get_user_data_dir() / GLOSSARY_FILENAME


def parse_glossary(text: str) -> list[GlossaryEntry]:
    """Entries from the file's text, in file order, first spelling of a word wins."""
    entries: list[GlossaryEntry] = []
    seen: set[str] = set()
    for raw in (text or "").lstrip("﻿").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        word, sep, note = line.partition(":")
        word = " ".join(word.split())[:MAX_WORD_CHARS].strip()
        note = " ".join(note.split())[:MAX_NOTE_CHARS].strip() if sep else ""
        if not word:
            continue
        key = word.casefold()
        if key in seen:
            continue
        seen.add(key)
        entries.append(GlossaryEntry(word, note))
        if len(entries) >= MAX_ENTRIES:
            break
    return entries


def load_glossary(path: Optional[Path] = None) -> list[GlossaryEntry]:
    """The user's glossary, or [] when there is none or it can't be read."""
    try:
        target = Path(path) if path else glossary_path()
        return parse_glossary(target.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return []
    except Exception as e:  # unreadable, bad encoding, no data dir, ...
        # The type only: the file holds names that should stay out of logs.
        logger.warning(f"Ignoring unreadable glossary: {type(e).__name__}")
        return []


def glossary_words(entries: Iterable[GlossaryEntry]) -> list[str]:
    return [e.word for e in entries]
