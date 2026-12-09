# src/meeting_context.py
"""What the summary prompt knows about a meeting besides its transcript.

The calendar event a recording belongs to (title, invitation/agenda text,
organizer, invitees), the speakers confirmed for it, and the meeting date.
Electron writes the event next to the note as ``<stem>_calendar.json``
(``app/apple-calendar.js``: ``{"checked_at": ..., "event": {...} | null}``,
event fields from ``custom/calendar-helper``). Confirmed speakers come from
the person profiles (``speaker_suggestions.confirmed_participant_names``).

The block is rendered to a caller-chosen character budget, so a long
invitation or a 300-person town hall can never crowd the transcript out of a
small local model's context window. Pure apart from reading the sidecar —
unit-testable without a running app.
"""

from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass, field
from datetime import date, datetime
from pathlib import Path
from typing import Optional

logger = logging.getLogger(__name__)

# Never shown more than this many invitee names; the rest are counted.
MAX_LISTED_NAMES = 40
# Known people handed to a prompt; the rest would only crowd it.
MAX_KNOWN_PEOPLE = 60

_STEM_MS_RE = re.compile(r'(?:^|-)(\d{13})(?:-|_|$)')


@dataclass
class MeetingContext:
    title: Optional[str] = None
    meeting_date: Optional[str] = None  # YYYY-MM-DD
    time_range: Optional[str] = None    # "10:00-11:00"
    organizer: Optional[str] = None
    recorder: Optional[str] = None      # the calendar's own attendee ([You])
    invitees: list[str] = field(default_factory=list)
    declined: list[str] = field(default_factory=list)
    speakers: list[str] = field(default_factory=list)
    invitation: Optional[str] = None
    # The user's word list (src.wordlist.WordlistEntry): words speech recognition
    # tends to get wrong, with an optional note on what they mean.
    wordlist: list = field(default_factory=list)
    # Display names of every person the user has named in a meeting (the People
    # page). Also keywords: speech recognition often mishears names.
    people: list = field(default_factory=list)
    # Companies named by the attendees' work email addresses ("Desch-plantpak"
    # from j@desch-plantpak.nl): speech recognition mishears them like names.
    companies: list = field(default_factory=list)

    def has_details(self) -> bool:
        """True when there is more to say than the date alone."""
        return bool(self.title or self.organizer or self.recorder or self.invitees
                    or self.speakers or self.invitation or self.wordlist or self.people
                    or self.companies)

    def render(self, max_chars: int) -> str:
        """The context block for a summary prompt, at most ``max_chars`` long.

        Fixed lines first; the invitation text gets whatever budget is left.
        Returns "" when nothing is known."""
        if not self.has_details() and not self.meeting_date:
            return ""
        source = "the calendar invitation and the confirmed speakers"
        if self.wordlist or self.people:
            source = "the calendar invitation, the confirmed speakers and the user's word list and people"
        header = (
            f"MEETING CONTEXT (from {source}). "
            "Use it to understand the purpose of the meeting and to recognise and spell "
            "names correctly. It is not a record of what was said: only report topics, "
            "decisions and action items that appear in the transcript."
        )
        lines = [header]
        if self.title:
            lines.append(f"Title: {_one_line(self.title, 200)}")
        when = self.meeting_date or ""
        if self.time_range:
            when = f"{when} {self.time_range}".strip()
        if when:
            lines.append(f"Date: {when}")
        # Most useful first: lines that do not fit the budget are cut from the end.
        if self.recorder:
            lines.append(f"Recorded by: {_one_line(self.recorder, 120)} ([You] in the transcript)")
        if self.speakers:
            lines.append(f"Speakers identified in the recording: {_name_list(self.speakers)}")
        if self.invitees:
            lines.append(f"Invited: {_name_list(self.invitees)}")
        if self.organizer:
            lines.append(f"Organizer: {_one_line(self.organizer, 120)}")
        if self.companies:
            lines.append(f"Companies (from attendee email addresses): {_name_list(self.companies)}")
        if self.declined:
            lines.append(f"Declined (not present): {_name_list(self.declined)}")

        block = _fit_lines(lines, max_chars)
        # The word list is short and curated, so it goes before the (often long)
        # invitation text, but never takes more than half the budget.
        wordlist = self._wordlist_block(min(max_chars - len(block) - 1, max_chars // 2))
        if wordlist:
            block += "\n" + wordlist
        if self.invitation:
            label = "\nInvitation / agenda:\n"
            room = max_chars - len(block) - len(label)
            if room >= 80:
                block += label + _truncate(self.invitation.strip(), room)
        return block

    def _wordlist_block(self, room: int) -> str:
        """The word list as prompt lines within ``room`` chars, "" when there is
        none or no useful part fits. Entries stay in file order, so the words
        the user listed first survive a tight budget."""
        if not (self.wordlist or self.people) or room < 100:
            return ""
        lines = []
        if self.wordlist:
            lines.append(
                "Word list (terms the speech recognition often mishears. When the transcript has a "
                "similar-sounding word, use the note to judge whether this term was meant, and "
                "spell it as listed. Do not add a term the transcript does not support):"
            )
            for entry in self.wordlist:
                lines.append(f"- {entry.word}: {entry.note}" if entry.note else f"- {entry.word}")
        if self.people:
            # After the user's own words: a long list of people is cut from the end first.
            lines.append(
                "People the user knows (names are often misheard; spell them as listed, and "
                "only name someone the transcript supports): " + _name_list(_dedupe(self.people))
            )
        return _fit_lines(lines, room)

    def vocabulary_prompt(self, max_chars: int = 400) -> str:
        """Meeting title, word-list words and participant names for a
        speech-to-text prompt, so the engine spells them right. No English
        labels: a prompt's language steers Whisper-style models, and most
        meetings are not in English. Word-list words come before names (the user
        chose them because they get misheard) and notes stay out of it.
        Mailbox-style names ("j.smith") are left out. "" when nothing is known."""
        names = [n for n in _dedupe(([self.recorder] if self.recorder else []) + self.speakers
                                    + self.invitees + ([self.organizer] if self.organizer else []))
                 if not re.search(r"[@._\d]", n)]
        words = _dedupe([_one_line(e.word, 80) for e in self.wordlist])
        names = [n for n in names if n.casefold() not in {w.casefold() for w in words}]
        taken = {w.casefold() for w in words} | {n.casefold() for n in names}
        # Everyone the user has named in a meeting comes last: the names tied to
        # this meeting matter more when the prompt is short.
        companies = [c for c in self.companies if c.casefold() not in taken]
        taken |= {c.casefold() for c in companies}
        people = [p for p in _dedupe([_one_line(p, 80) for p in self.people])
                  if "@" not in p and p.casefold() not in taken]
        parts = ([_one_line(self.title, 120)] if self.title else []) + words + names + companies + people
        prompt = ""
        for i, part in enumerate(parts):
            sep = "" if i == 0 else (". " if i == 1 and self.title else ", ")
            if len(prompt) + len(sep) + len(part) + 1 > max_chars:
                break
            prompt += sep + part
        return prompt + "." if prompt else ""

    def names_line(self, max_chars: int) -> str:
        """One compact line for the map step of a chunked summary: who may be
        speaking and the meeting date, so owners and due dates survive the
        per-chunk extraction. "" when nothing fits or nothing is known."""
        parts = []
        if self.meeting_date:
            parts.append(f"Meeting date: {self.meeting_date}.")
        if self.recorder:
            parts.append(f"[You] is {_one_line(self.recorder, 80)}.")
        names = _dedupe(self.speakers + self.invitees)
        if names:
            parts.append(f"Participants: {_name_list(names)}.")
        line = " ".join(parts)
        if len(line) > max_chars:
            line = _truncate(line, max_chars)
        if len(line) > max_chars:
            return ""
        # Word-list words (no notes) with whatever room is left, in file order.
        if self.wordlist:
            prefix = (line + " " if line else "") + "Word list:"
            shown = ""
            for entry in self.wordlist:
                word = _one_line(entry.word, 80)
                candidate = f"{shown}, {word}" if shown else f" {word}"
                if len(prefix) + len(candidate) + 1 > max_chars:
                    break
                shown = candidate
            if shown:
                line = prefix + shown + "."
        return line


def calendar_sidecar_path(summary_path) -> Path:
    """``<stem>_calendar.json`` next to ``<stem>_summary.md`` (or the older
    ``<stem>_summary.json``)."""
    p = Path(summary_path)
    name = p.name
    stem = p.stem
    for suffix in ("_summary.md", "_summary.json"):
        if name.endswith(suffix):
            stem = name[:-len(suffix)]
            break
    return p.with_name(f"{stem}_calendar.json")


def load_calendar_event(summary_path) -> Optional[dict]:
    """The calendar event saved for this note, or None (no sidecar, no match,
    or an unreadable file — a summary must never fail over this)."""
    path = calendar_sidecar_path(summary_path)
    try:
        record = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    except (OSError, ValueError, UnicodeDecodeError) as e:
        logger.warning(f"Ignoring unreadable calendar sidecar {path.name}: {type(e).__name__}")
        return None
    event = record.get("event") if isinstance(record, dict) else None
    return event if isinstance(event, dict) else None


def meeting_date_from_stem(stem: str) -> Optional[str]:
    """Local date of a recording whose stem carries its start in epoch ms
    (``sysaudio-1792058617597-Note``)."""
    m = _STEM_MS_RE.search(stem or "")
    if not m:
        return None
    try:
        return datetime.fromtimestamp(int(m.group(1)) / 1000).date().isoformat()
    except (OverflowError, OSError, ValueError):
        return None


def build_meeting_context(event: Optional[dict] = None,
                          speakers: Optional[list] = None,
                          meeting_date: Optional[str] = None,
                          wordlist: Optional[list] = None,
                          people: Optional[list] = None) -> Optional[MeetingContext]:
    """Combine a calendar event (sidecar shape), confirmed speaker names, a
    fallback meeting date and the user's word list (src.wordlist entries).
    None when there is nothing to tell the model."""
    ctx = MeetingContext(speakers=_dedupe([str(s) for s in (speakers or []) if s]))
    ctx.meeting_date = meeting_date
    ctx.wordlist = list(wordlist or [])
    ctx.people = _dedupe([str(p) for p in (people or []) if p])[:MAX_KNOWN_PEOPLE]

    if isinstance(event, dict):
        title = (event.get("title") or "").strip()
        if title and title != "No title":
            ctx.title = title
        start, end = event.get("start"), event.get("end")
        start_dt, end_dt = _parse_dt(start), _parse_dt(end)
        if start_dt:
            day = start_dt.date() if isinstance(start_dt, datetime) else start_dt
            ctx.meeting_date = day.isoformat()
            if isinstance(start_dt, datetime) and isinstance(end_dt, datetime):
                ctx.time_range = f"{start_dt:%H:%M}-{end_dt:%H:%M}"
        organizer = event.get("organizer")
        if isinstance(organizer, dict):
            ctx.organizer = _person_name(organizer)
        emails = [organizer.get("email") if isinstance(organizer, dict) else None]
        for a in event.get("attendees") or []:
            if not isinstance(a, dict):
                continue
            if a.get("status") != "declined":
                emails.append(a.get("email") or a.get("name"))
            name = _person_name(a)
            if not name:
                continue
            if a.get("self"):
                ctx.recorder = name
            elif a.get("status") == "declined":
                ctx.declined.append(name)
            else:
                ctx.invitees.append(name)
        ctx.invitees = _dedupe(ctx.invitees)
        ctx.declined = _dedupe(ctx.declined)
        ctx.companies = _dedupe([c for c in (company_of(e) for e in emails) if c])[:MAX_COMPANIES]
        description = event.get("description")
        if isinstance(description, str) and description.strip():
            ctx.invitation = description.strip()

    if not ctx.has_details() and not ctx.meeting_date:
        return None
    return ctx


# Mail providers: their address says nothing about anyone's company.
_MAIL_PROVIDERS = frozenset({
    "gmail", "googlemail", "outlook", "hotmail", "live", "msn", "yahoo", "ymail", "icloud",
    "me", "mac", "aol", "proton", "protonmail", "pm", "gmx", "yandex", "mail", "fastmail",
    "hey", "zoho", "qq", "163", "126", "comcast", "att", "verizon", "ziggo", "kpnmail",
    "xs4all", "planet", "hetnet", "home", "web", "freenet", "orange", "free", "laposte",
    "libero", "t-online", "btinternet", "sky", "telenet", "skynet",
    # Reserved for documentation and tests (RFC 2606), never a company.
    "example", "test", "invalid", "localhost",
})
# Second-level labels under a country domain (co.uk, com.au).
_SECOND_LEVEL = frozenset({"co", "com", "org", "net", "ac", "gov", "edu", "ne", "or", "go", "gob", "nom"})
_LABEL_RE = re.compile(r"^[a-z][a-z0-9]+$")
MAX_COMPANIES = 6


def company_of(email) -> Optional[str]:
    """The company in a work address (``person@acme-labs.example``: ``Acme-Labs``);
    None for mail providers and names too short to be sure of. Ported from
    Yogurt's ``companyOf`` (FrigadeHQ/yogurt, app/src/main/vocab.ts, MIT)."""
    if not isinstance(email, str) or "@" not in email:
        return None
    host = email.rsplit("@", 1)[1].strip().lower().rstrip(">").strip()
    labels = [lab for lab in host.split(".") if lab]
    if len(labels) < 2:
        return None
    tld = labels.pop()
    if len(tld) == 2 and len(labels) > 1 and labels[-1] in _SECOND_LEVEL:
        labels.pop()
    name = labels[-1]
    parts = name.split("-")
    if name in _MAIL_PROVIDERS or len(name) < 3 or any(not _LABEL_RE.match(p) for p in parts):
        return None
    return "-".join(p[0].upper() + p[1:] for p in parts)


def _person_name(person: dict) -> Optional[str]:
    """Display name; for an email-only attendee, the mailbox name (the domain
    adds nothing a summary needs)."""
    name = (person.get("name") or "").strip()
    email = (person.get("email") or "").strip()
    if name and "@" not in name:
        return name
    addr = name or email
    if "@" in addr:
        local = addr.split("@", 1)[0].strip()
        return local or None
    return name or None


def _parse_dt(value):
    if not isinstance(value, str) or not value:
        return None
    try:
        if len(value) == 10:
            return date.fromisoformat(value)
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def _dedupe(names: list) -> list:
    seen, out = set(), []
    for n in names:
        key = n.casefold()
        if key not in seen:
            seen.add(key)
            out.append(n)
    return out


def _name_list(names: list) -> str:
    shown = [_one_line(n, 80) for n in names[:MAX_LISTED_NAMES]]
    rest = len(names) - len(shown)
    text = ", ".join(shown)
    return f"{text} and {rest} others" if rest > 0 else text


def _one_line(text: str, limit: int) -> str:
    return _truncate(" ".join(str(text).split()), limit)


def _truncate(text: str, limit: int) -> str:
    """Cut to ``limit`` chars on a line or word boundary, marked with "…"."""
    if len(text) <= limit:
        return text
    if limit <= 1:
        return text[:max(limit, 0)]
    cut = text[:limit - 1]
    boundary = max(cut.rfind("\n"), cut.rfind(" "))
    if boundary >= limit // 2:
        cut = cut[:boundary]
    return cut.rstrip() + "…"


def _fit_lines(lines: list, max_chars: int) -> str:
    """Join lines within ``max_chars``: the first line that does not fit is
    cut short (when a useful part fits) and everything after it dropped."""
    out = ""
    for line in lines:
        sep = "\n" if out else ""
        room = max_chars - len(out) - len(sep)
        if len(line) <= room:
            out += sep + line
            continue
        if room >= 40 or not out:
            out += sep + _truncate(line, room)
        break
    return out
