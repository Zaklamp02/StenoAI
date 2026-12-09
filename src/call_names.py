"""Names for the other side of a call, from what the call app showed.

While a meeting records on macOS (with the setting on and Accessibility
allowed), Electron reads the call app's window (Zoom, Teams, Google Meet in a
browser, Webex) about twice a second and keeps who it marked as talking,
in audio time, as ``<stem>_call_names.json`` (app/call-names.js). After
diarization, each speaker of the system channel is named after the person the
app showed talking while they spoke, or the only other person in the call.

Never a guess: a name only when the app marked one other person for most of
the time, and never the user's own name. Anything else keeps its label
("Others", "Speaker 2"), so a changed or unreadable app means the old labels,
never a wrong name. Nothing leaves the computer.

The rules are a port of Yogurt's (FrigadeHQ/yogurt,
app/src/main/callNames/attribute.ts, MIT), which were measured on real calls.
"""

from __future__ import annotations

import json
import logging
import re
import unicodedata
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Sequence

logger = logging.getLogger(__name__)

SIDECAR_SUFFIX = "_call_names.json"
FORMAT = 1

# A reading stands until the next one, but never longer than this: a stuck
# app never keeps naming someone.
HOLD_MS = 2000
# A name needs more than this share of the time.
MOST = 0.5
# A talking mark that stays on a tile while others come and go is not talking
# (a pinned or presenting tile in Meet): over 2.5 min each side of a line, a
# name marked in 80% of 40+ readings, while two or more are marked in half of
# them, is dropped.
STEADY_SPAN_MS = 150_000
STEADY_MIN = 40
STEADY_SHARE = 0.8
CROWDED_SHARE = 0.5

_SUFFIX = re.compile(r"^(jr|sr|ii|iii|iv|phd|md|esq)\.?$")
_FAMILY_GIVEN = re.compile(r"^([^,@]+),\s*([^,@]+)$")


def sidecar_path(output_dir, stem: str) -> Path:
    return Path(output_dir) / f"{stem}{SIDECAR_SUFFIX}"


def load_my_names(path) -> List[str]:
    """The user's own names the recording knew (Settings, the Mac account)."""
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    names = data.get("my_names") if isinstance(data, dict) else None
    if not isinstance(names, list):
        return []
    return [n for n in names if isinstance(n, str) and n.strip()][:5] if isinstance(names, list) else []


def load_samples(path) -> List[dict]:
    """The readings in a call-names sidecar, or [] when there is none or it
    cannot be read."""
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    if not isinstance(data, dict) or data.get("format") != FORMAT or not isinstance(data.get("samples"), list):
        return []
    out = []
    for s in data["samples"]:
        if not isinstance(s, dict) or not isinstance(s.get("ms"), (int, float)):
            continue
        speaking, participants = s.get("speaking"), s.get("participants")
        out.append({
            "ms": float(s["ms"]),
            "speaking": [x for x in speaking if isinstance(x, str)] if isinstance(speaking, list) else [],
            "participants": [x for x in participants if isinstance(x, str)] if isinstance(participants, list) else [],
            "me": s.get("me") if isinstance(s.get("me"), str) else None,
            "ok": s.get("ok") is not False,
            "most": s.get("most") if isinstance(s.get("most"), int) else None,
        })
    out.sort(key=lambda s: s["ms"])
    return out


def norm(name: str) -> str:
    """A name for comparing only: "Okafor, Riley" equals "Riley Okafor"."""
    flat = " ".join(unicodedata.normalize("NFKC", name).split()).lower()
    m = _FAMILY_GIVEN.match(flat)
    if not m:
        return flat
    family, given = m.group(1).strip(), m.group(2).strip()

    def plain(x):
        return 0 < len(x) and len(x.split(" ")) <= 3

    return f"{given} {family}" if plain(family) and plain(given) and not _SUFFIX.match(given) else flat


def _is_me(name: str, sample: dict, my_names: Sequence[str]) -> bool:
    n = norm(name)
    return (sample.get("me") is not None and norm(sample["me"]) == n) or any(m and norm(m) == n for m in my_names)


def _steady_marks(samples: List[dict], at_ms: float, my_names) -> set:
    seen = [s for s in samples if s["ok"] and s["participants"] and abs(s["ms"] - at_ms) <= STEADY_SPAN_MS]
    if len(seen) < STEADY_MIN:
        return set()
    marked: Dict[str, int] = {}
    crowded = 0
    for s in seen:
        others = {norm(p) for p in s["speaking"] if not _is_me(p, s, my_names)}
        if len(others) >= 2:
            crowded += 1
        for p in others:
            marked[p] = marked.get(p, 0) + 1
    if crowded < CROWDED_SHARE * len(seen):
        return set()
    return {p for p, n in marked.items() if n >= STEADY_SHARE * len(seen)}


def _who_at(s: dict, my_names, steady: set) -> Optional[str]:
    """Who the other side was at one reading, or None when it can't be told."""
    if not s["ok"]:
        return None
    people = []
    for p in s["participants"]:
        if not any(norm(q) == norm(p) for q in people):
            people.append(p)
    roster = {norm(p) for p in people}
    outside = any(not _is_me(p, s, my_names) and norm(p) not in roster for p in s["speaking"])
    # One other person in the call: the call's sound can only be them.
    if len(people) == 2 and (s.get("most") or 2) <= 2 and not outside:
        mine = [p for p in people if _is_me(p, s, my_names)]
        if len(mine) == 1:
            return next(p for p in people if not _is_me(p, s, my_names))
    others = []
    for p in s["speaking"]:
        if not _is_me(p, s, my_names) and norm(p) not in steady and p not in others:
            others.append(p)
    return others[0] if len(others) == 1 else None


def name_time(span_start_ms: float, span_end_ms: float, samples: List[dict],
              my_names: Sequence[str] = ()) -> Dict[str, float]:
    """Milliseconds of [start, end] during which the app showed each person
    as the one other person talking."""
    time: Dict[str, float] = {}
    if not samples or span_end_ms <= span_start_ms:
        return time
    steady = _steady_marks(samples, (span_start_ms + span_end_ms) / 2, my_names)
    for i, s in enumerate(samples):
        a = s["ms"]
        nxt = samples[i + 1]["ms"] if i + 1 < len(samples) else float("inf")
        b = min(nxt, a + HOLD_MS)
        overlap = min(b, span_end_ms) - max(a, span_start_ms)
        if overlap <= 0:
            continue
        who = _who_at(s, my_names, steady)
        if who:
            time[who] = time.get(who, 0.0) + overlap
    return time


def name_for(span_start_ms: float, span_end_ms: float, samples: List[dict],
             my_names: Sequence[str] = ()) -> Optional[str]:
    """The name for a line spoken over [start, end], or None."""
    time = name_time(span_start_ms, span_end_ms, samples, my_names)
    if not time:
        return None
    best, ms = max(time.items(), key=lambda kv: kv[1])
    return best if ms > MOST * (span_end_ms - span_start_ms) else None


def _label_safe(name: str) -> Optional[str]:
    """A name as a transcript label: one line, no brackets (labels sit in
    ``[...]``), and never one of the reserved labels."""
    clean = " ".join(name.replace("[", "(").replace("]", ")").split())
    if not clean or len(clean) > 60 or clean.casefold() in ("you", "others") or clean.startswith("__diar__"):
        return None
    return clean


def name_system_turns(turns: List[tuple], spans: Dict[int, tuple], samples: List[dict],
                      diarized: bool, my_names: Iterable[str] = ()) -> tuple:
    """Rename system-channel turns after the people the call app showed.

    ``turns`` are the transcriber's ``(start, label, text, channel, raw_sid)``
    tuples; ``spans`` maps a turn's index to its ``(start_s, end_s)``. With a
    diarized system channel each speaker label is a cluster and is renamed as
    a whole, after the name with most of its time; without, each line is
    named on its own. Returns ``(turns, stats)``.
    """
    my_names = [m for m in my_names if m]
    stats = {"call_names_samples": len(samples), "call_names_named_turns": 0, "call_names_people": 0}
    if not samples:
        return turns, stats
    per_turn: Dict[int, Dict[str, float]] = {}
    for i, t in enumerate(turns):
        if t[3] != "system" or i not in spans:
            continue
        start, end = spans[i]
        per_turn[i] = name_time(start * 1000.0, end * 1000.0, samples, my_names)

    rename: Dict[int, str] = {}
    if diarized:
        groups: Dict[str, List[int]] = {}
        for i in per_turn:
            groups.setdefault(turns[i][1], []).append(i)
        for label, idxs in groups.items():
            total = sum((spans[i][1] - spans[i][0]) * 1000.0 for i in idxs)
            time: Dict[str, float] = {}
            for i in idxs:
                for who, ms in per_turn[i].items():
                    time[who] = time.get(who, 0.0) + ms
            if not time or total <= 0:
                continue
            best, ms = max(time.items(), key=lambda kv: kv[1])
            name = _label_safe(best)
            if name and ms > MOST * total:
                for i in idxs:
                    rename[i] = name
    else:
        for i, time in per_turn.items():
            span_ms = (spans[i][1] - spans[i][0]) * 1000.0
            if not time or span_ms <= 0:
                continue
            best, ms = max(time.items(), key=lambda kv: kv[1])
            name = _label_safe(best)
            if name and ms > MOST * span_ms:
                rename[i] = name

    if not rename:
        return turns, stats
    out = [(t[0], rename[i], *t[2:]) if i in rename else t for i, t in enumerate(turns)]
    stats["call_names_named_turns"] = len(rename)
    stats["call_names_people"] = len(set(rename.values()))
    return out, stats
