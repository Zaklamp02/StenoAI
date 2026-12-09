# src/wordlist.py
"""The user's word list: words that speech recognition tends to get wrong.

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

A new transcript also gets a spelling pass (``spell_words``) that writes each
listed word the way the user spelled it; the engine's own text is kept next to
it as ``<stem>_transcript_raw.txt``. The file lives outside the
repository because it usually holds client and colleague names.

Pure apart from reading the file, and never raises: a summary or a transcription
must not fail over an optional word list.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Optional

logger = logging.getLogger(__name__)

WORDLIST_FILENAME = "wordlist.txt"

# Keep a runaway file from crowding a prompt; the prompts also have their own
# character budgets, applied at render time.
MAX_ENTRIES = 200
MAX_WORD_CHARS = 80
MAX_NOTE_CHARS = 200


@dataclass(frozen=True)
class WordlistEntry:
    word: str
    note: str = ""


def wordlist_path() -> Path:
    """``<user data dir>/wordlist.txt`` (honours STENOAI_USER_DATA_DIR)."""
    from src.config import get_user_data_dir
    return get_user_data_dir() / WORDLIST_FILENAME


def parse_wordlist(text: str) -> list[WordlistEntry]:
    """Entries from the file's text, in file order, first spelling of a word wins."""
    entries: list[WordlistEntry] = []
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
        entries.append(WordlistEntry(word, note))
        if len(entries) >= MAX_ENTRIES:
            break
    return entries


def load_wordlist(path: Optional[Path] = None) -> list[WordlistEntry]:
    """The user's word list, or [] when there is none or it can't be read."""
    try:
        target = Path(path) if path else wordlist_path()
        return parse_wordlist(target.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return []
    except Exception as e:  # unreadable, bad encoding, no data dir, ...
        # The type only: the file holds names that should stay out of logs.
        logger.warning(f"Ignoring unreadable word list: {type(e).__name__}")
        return []


def wordlist_words(entries: Iterable[WordlistEntry]) -> list[str]:
    return [e.word for e in entries]


# --- Spelling pass --------------------------------------------------------
#
# Engines without a prompt hook (Parakeet) never see the word list, so a new
# transcript gets one deterministic pass that writes each listed word the way
# the user spelled it. Ported from Yogurt's dictation spelling
# (FrigadeHQ/yogurt, app/src/main/dictation/words.ts, MIT).
#
# * any case, and a word heard split by a space or hyphen ("post hog",
#   "open-ai"), as long as the edges are whole words ("AI" never matches
#   inside "said");
# * a word of SPELL_FUZZY_FROM letters or more may also be heard one letter
#   added, dropped or changed ("Frigate" for "Frigade"), one word or two heard
#   apart, but only when it starts with the same letter.
#
# Idempotent: a listed word always matches itself and is written back
# unchanged, so running it again (a re-transcription) never stacks edits.

import re as _re

SPELL_FUZZY_FROM = 6

_WORD_CHAR = r"[^\W_]"  # a letter or digit, any script


def _plain(s: str) -> str:
    return "".join(ch for ch in s.casefold() if ch.isalnum())


def _one_off(a: str, b: str) -> bool:
    """At most one letter added, dropped or changed between ``a`` and ``b``."""
    if abs(len(a) - len(b)) > 1:
        return False
    i = 0
    while i < len(a) and i < len(b) and a[i] == b[i]:
        i += 1
    return (a[i + 1:] == b[i + 1:]) or (a[i + 1:] == b[i:]) or (a[i:] == b[i + 1:])


def spell_words(text: str, words: Iterable[str]) -> str:
    """``text`` with every listed word written as the user spelled it."""
    if not text:
        return text
    words = [w for w in (str(w).strip() for w in words) if w]
    if not words:
        return text
    out = text
    for word in words:
        letters = [ch for ch in word if not ch.isspace() and ch != "-"]
        if not letters:
            continue
        body = "[ -]?".join(_re.escape(ch) for ch in letters)
        pattern = _re.compile(rf"(?<!{_WORD_CHAR}){body}(?!{_WORD_CHAR})", _re.IGNORECASE)
        out = pattern.sub(lambda _m, w=word: w, out)

    fuzzy = [(w, _plain(w)) for w in words]
    fuzzy = [(w, p) for w, p in fuzzy if len(p) >= SPELL_FUZZY_FROM]
    if not fuzzy:
        return out
    spans = [(m.start(), m.end(), m.group(0).casefold()) for m in _re.finditer(r"[^\W_]+", out)]
    edits: list[tuple[int, int, str]] = []
    i = 0
    while i < len(spans):
        matched = False
        for n in (2, 1):
            if i + n > len(spans):
                continue
            last = spans[i + n - 1]
            if n == 2 and out[spans[i][1]:last[0]] not in (" ", "-"):
                continue
            heard = "".join(s[2] for s in spans[i:i + n])
            hit = next((w for w, p in fuzzy
                        if heard != p and heard[:1] == p[:1] and _one_off(heard, p)), None)
            if hit:
                edits.append((spans[i][0], last[1], hit))
                i += n
                matched = True
                break
        if not matched:
            i += 1
    for start, end, word in reversed(edits):
        out = out[:start] + word + out[end:]
    return out
