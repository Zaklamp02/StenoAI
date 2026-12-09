"""Steno as a local MCP server, so an AI app on this computer (Claude, Cursor,
...) can read the user's notes.

The AI app starts ``stenoai mcp`` itself and talks JSON-RPC over stdin/stdout
(the MCP stdio transport); nothing listens on a port or socket. It is off until
the user turns it on in Settings -> Integrations, and the switch is read on
every call, so turning it off works at once without restarting the AI app.
Until then every tool answers with where to turn it on and gives nothing.

Reading is all it does unless the user also lets AI apps make changes; even
then the only changes are renaming a note and filing it into a folder.
Nothing can be deleted. Text here goes to the other app's model, never to
Steno's interface, so it is not translated.

Idea from Yogurt (FrigadeHQ/yogurt, app/src/main/mcp/*, MIT).
"""

from __future__ import annotations

import json
import re
import sys
from datetime import datetime
from pathlib import Path
from typing import Callable, Dict, List, Optional

PROTOCOL_VERSIONS = ("2025-06-18", "2025-03-26", "2024-11-05")
SERVER_INFO = {"name": "steno", "title": "Steno meeting notes", "version": "1"}
MAX_LIST = 100
MAX_TEXT = 200_000  # characters of one note part handed to the other app

OFF_MESSAGE = ("Steno's AI app access is off. The user can turn it on in Steno: "
               "Settings -> Integrations -> AI apps.")
CHANGES_OFF_MESSAGE = ("Steno lets AI apps read notes but not change them. The user can allow "
                       "changes in Steno: Settings -> Integrations -> AI apps.")

_NOTE_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 _.\-()&+,']{0,240}$")


class ToolError(Exception):
    """A refusal or bad argument, shown to the other app's model as text."""


# ---------------------------------------------------------------------------
# Notes on disk


class Notes:
    """Read-and-small-edits access to the notes in the output folder."""

    def __init__(self, output_dir: Path, parse_markdown: Callable[[Path], Dict]):
        self.output_dir = Path(output_dir)
        self._parse_markdown = parse_markdown

    def _files(self) -> Dict[str, Path]:
        found: Dict[str, Path] = {}
        if not self.output_dir.is_dir():
            return found
        # JSON wins over .md for the same note, like list-meetings.
        for pattern, suffix in (("*_summary.md", "_summary.md"), ("*_summary.json", "_summary.json")):
            for p in self.output_dir.glob(pattern):
                if p.is_file() and not p.is_symlink():
                    found[p.name[: -len(suffix)]] = p
        return found

    def path_of(self, note_id: str) -> Path:
        if not isinstance(note_id, str) or not _NOTE_ID.match(note_id):
            raise ToolError("Unknown note id. Use list_notes or search_notes to find one.")
        p = self._files().get(note_id)
        if p is None:
            raise ToolError("Unknown note id. Use list_notes or search_notes to find one.")
        return p

    def load(self, note_id: str) -> Dict:
        p = self.path_of(note_id)
        if p.suffix == ".md":
            data = self._parse_markdown(p)
            data["_body"] = _markdown_sections(p.read_text(encoding="utf-8"))
        else:
            data = json.loads(p.read_text(encoding="utf-8"))
            data["_body"] = None
        return data

    def all(self) -> List[Dict]:
        out = []
        for note_id, p in self._files().items():
            try:
                data = self.load(note_id)
            except Exception:
                continue
            out.append(_summary_row(note_id, data))
        out.sort(key=lambda r: r.get("date") or "", reverse=True)
        return out


def _markdown_sections(text: str) -> Dict[str, str]:
    """Body of a .md note split into summary / transcript / my_notes."""
    body = text
    if text.startswith("---"):
        parts = text.split("---")
        if len(parts) >= 3:
            body = "---".join(parts[2:])
    sections = {"summary": body, "transcript": "", "my_notes": ""}
    m = re.search(r"^## Transcript\s*$", body, re.MULTILINE)
    if m:
        sections["summary"] = body[: m.start()]
        rest = body[m.end():]
        n = re.search(r"^## User Notes\s*$", rest, re.MULTILINE)
        if n:
            sections["transcript"], sections["my_notes"] = rest[: n.start()], rest[n.end():]
        else:
            sections["transcript"] = rest
    return {k: v.strip() for k, v in sections.items()}


def _summary_row(note_id: str, data: Dict) -> Dict:
    info = data.get("session_info") or {}
    duration = info.get("duration_seconds")
    return {
        "id": note_id,
        "title": info.get("name") or note_id,
        "date": info.get("processed_at") or info.get("date") or "",
        "duration_minutes": round(duration / 60) if isinstance(duration, (int, float)) else None,
        "folders": data.get("folders") or [],
    }


def _part_text(data: Dict, part: str) -> str:
    body = data.get("_body")
    if part == "transcript":
        text = (data.get("diarised_text") or data.get("transcript") or "") if body is None or not body["transcript"] \
            else body["transcript"]
        return text or "(no transcript)"
    if part == "my_notes":
        return (body["my_notes"] if body else data.get("user_notes")) or "(no notes written by the user)"
    if body is not None:
        return body["summary"] or "(no summary)"
    lines = []
    if data.get("summary"):
        lines += [str(data["summary"]), ""]
    for key, heading in (("key_points", "Key points"), ("action_items", "Action items")):
        items = data.get(key) or []
        if items:
            lines.append(f"## {heading}")
            lines += [f"- {i if isinstance(i, str) else json.dumps(i, ensure_ascii=False)}" for i in items]
            lines.append("")
    return "\n".join(lines).strip() or "(no summary)"


def _cap(text: str) -> str:
    return text if len(text) <= MAX_TEXT else text[:MAX_TEXT] + "\n\n[cut off: the note is longer]"


# ---------------------------------------------------------------------------
# Tools


def _folders():
    from src.folders import get_folders_manager
    return get_folders_manager()


def _folder_names() -> Dict[str, str]:
    return {f["id"]: f["name"] for f in _folders().list_folders() if f.get("id")}


def _resolve_folder(value) -> Optional[str]:
    if value in (None, ""):
        return None
    if not isinstance(value, str):
        raise ToolError("folder must be a folder name or id.")
    names = _folder_names()
    if value in names:
        return value
    by_name = [fid for fid, name in names.items() if name.casefold() == value.strip().casefold()]
    if len(by_name) == 1:
        return by_name[0]
    raise ToolError(f"No folder called {value!r}. Use list_folders to see them.")


def _with_folder_names(rows: List[Dict]) -> List[Dict]:
    names = _folder_names()
    for r in rows:
        r["folders"] = [names.get(f, f) for f in r.get("folders", [])]
    return rows


def _limit(args: Dict, default: int = 20) -> int:
    value = args.get("limit", default)
    if not isinstance(value, int) or value < 1:
        return default
    return min(value, MAX_LIST)


def tool_list_notes(notes: Notes, args: Dict):
    rows = notes.all()
    folder = _resolve_folder(args.get("folder"))
    if folder:
        rows = [r for r in rows if folder in r["folders"]]
    since = args.get("since")
    if isinstance(since, str) and since:
        try:
            datetime.fromisoformat(since[:10])
        except ValueError:
            raise ToolError("since must be a date like 2026-12-01.")
        rows = [r for r in rows if (r["date"] or "")[:10] >= since[:10]]
    query = (args.get("query") or "").strip().casefold() if isinstance(args.get("query"), str) else ""
    if query:
        rows = [r for r in rows if query in r["title"].casefold()]
    return {"notes": _with_folder_names(rows[: _limit(args)]), "total": len(rows)}


def tool_get_note(notes: Notes, args: Dict):
    note_id = args.get("id")
    part = args.get("part") or "summary"
    if part not in ("summary", "transcript", "my_notes", "all"):
        raise ToolError("part must be summary, transcript, my_notes or all.")
    data = notes.load(note_id)
    row = _with_folder_names([_summary_row(note_id, data)])[0]
    parts = ("summary", "my_notes", "transcript") if part == "all" else (part,)
    text = "\n\n".join(f"# {p.replace('_', ' ').title()}\n\n{_part_text(data, p)}" for p in parts)
    return {**row, "text": _cap(text)}


def tool_search_notes(notes: Notes, args: Dict):
    text = args.get("text")
    if not isinstance(text, str) or not text.strip():
        raise ToolError("text is required.")
    needle = text.strip().casefold()
    hits = []
    for row in notes.all():
        try:
            data = notes.load(row["id"])
        except Exception:
            continue
        for part in ("summary", "my_notes", "transcript"):
            body = _part_text(data, part)
            at = body.casefold().find(needle)
            if at != -1:
                start = max(0, at - 160)
                snippet = body[start: at + len(needle) + 160].replace("\n", " ")
                hits.append({**row, "found_in": part, "snippet": ("…" if start else "") + snippet + "…"})
                break
        if len(hits) >= _limit(args):
            break
    return {"results": _with_folder_names(hits)}


def tool_list_folders(_notes: Notes, _args: Dict):
    return {"folders": [{"id": fid, "name": name} for fid, name in _folder_names().items()]}


def _rename_markdown(path: Path, title: str) -> None:
    from src.config import _atomic_write_text
    raw = path.read_text(encoding="utf-8")
    quoted = json.dumps(title, ensure_ascii=False)  # a valid YAML double-quoted scalar
    if raw.startswith("---"):
        parts = raw.split("---")
        if len(parts) >= 3:
            lines = parts[1].split("\n")
            for i, line in enumerate(lines):
                if line.split(":", 1)[0].strip() == "title":
                    lines[i] = f"title: {quoted}"
                    break
            else:
                lines.insert(len(lines) - 1 if lines and lines[-1] == "" else len(lines), f"title: {quoted}")
            _atomic_write_text(path, "---".join(["", "\n".join(lines), *parts[2:]]))
            return
    raise ToolError("This note cannot be renamed here; rename it in Steno.")


def tool_rename_note(notes: Notes, args: Dict):
    title = args.get("title")
    if not isinstance(title, str) or not title.strip() or len(title) > 200:
        raise ToolError("title must be 1 to 200 characters.")
    # One line, no control characters, and never the `---` that fences a
    # note's frontmatter (a title holding it would split the frontmatter).
    title = "".join(ch for ch in title if ch.isprintable() or ch.isspace())
    title = re.sub(r"-{3,}", "\u2013", " ".join(title.split()))
    if not title:
        raise ToolError("title must be 1 to 200 characters.")
    path = notes.path_of(args.get("id"))
    if path.suffix == ".md":
        _rename_markdown(path, title)
    else:
        from src.config import _atomic_write_json
        data = json.loads(path.read_text(encoding="utf-8"))
        data.setdefault("session_info", {})["name"] = title
        _atomic_write_json(path, data)
    return {"id": args.get("id"), "title": title, "renamed": True}


def tool_move_note_to_folder(notes: Notes, args: Dict):
    path = notes.path_of(args.get("id"))
    target = _resolve_folder(args.get("folder"))
    mgr = _folders()
    current = notes.load(args.get("id")).get("folders") or []
    if target and not mgr.add_meeting_to_folder(path, target):
        raise ToolError("Steno could not file the note.")
    for fid in current:
        if fid != target:
            mgr.remove_meeting_from_folder(path, fid)
    return {"id": args.get("id"), "folder": _folder_names().get(target) if target else None}


_ID = {"type": "string", "description": "A note id from list_notes or search_notes."}
_LIMIT = {"type": "integer", "minimum": 1, "maximum": MAX_LIST, "description": "At most this many (default 20)."}

READ_TOOLS = [
    {"name": "list_notes", "title": "List meeting notes",
     "description": "The user's meeting notes in Steno, newest first: id, title, date, length and folders.",
     "inputSchema": {"type": "object", "properties": {
         "query": {"type": "string", "description": "Only notes whose title contains this."},
         "folder": {"type": "string", "description": "Only notes in this folder (name or id)."},
         "since": {"type": "string", "description": "Only notes from this date on, like 2026-12-01."},
         "limit": _LIMIT}},
     "annotations": {"readOnlyHint": True}, "run": tool_list_notes},
    {"name": "get_note", "title": "Read a meeting note",
     "description": "One note's summary, the user's own notes, its transcript, or all three.",
     "inputSchema": {"type": "object", "required": ["id"], "properties": {
         "id": _ID,
         "part": {"type": "string", "enum": ["summary", "transcript", "my_notes", "all"],
                  "description": "Which part (default summary)."}}},
     "annotations": {"readOnlyHint": True}, "run": tool_get_note},
    {"name": "search_notes", "title": "Search meeting notes",
     "description": "Notes whose summary, the user's notes or transcript mention some text, with a snippet.",
     "inputSchema": {"type": "object", "required": ["text"], "properties": {
         "text": {"type": "string", "description": "Words to look for (not case-sensitive)."}, "limit": _LIMIT}},
     "annotations": {"readOnlyHint": True}, "run": tool_search_notes},
    {"name": "list_folders", "title": "List folders",
     "description": "The folders the user keeps notes in.",
     "inputSchema": {"type": "object", "properties": {}},
     "annotations": {"readOnlyHint": True}, "run": tool_list_folders},
]
CHANGE_TOOLS = [
    {"name": "rename_note", "title": "Rename a meeting note",
     "description": "Give a note a new title.",
     "inputSchema": {"type": "object", "required": ["id", "title"], "properties": {
         "id": _ID, "title": {"type": "string", "description": "The new title."}}},
     "annotations": {"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True},
     "run": tool_rename_note},
    {"name": "move_note_to_folder", "title": "File a note into a folder",
     "description": "Put a note in one folder (name or id), or in none when folder is empty.",
     "inputSchema": {"type": "object", "required": ["id"], "properties": {
         "id": _ID, "folder": {"type": "string", "description": "Folder name or id; empty for no folder."}}},
     "annotations": {"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True},
     "run": tool_move_note_to_folder},
]


def _public(tool: Dict) -> Dict:
    return {k: v for k, v in tool.items() if k != "run"}


# ---------------------------------------------------------------------------
# JSON-RPC


class Server:
    def __init__(self, notes: Notes, settings: Callable[[], Dict]):
        self.notes = notes
        self.settings = settings  # -> {"enabled": bool, "allow_changes": bool}, read per call

    def _tools(self, allow_changes: bool) -> List[Dict]:
        return READ_TOOLS + (CHANGE_TOOLS if allow_changes else [])

    def handle(self, msg: Dict) -> Optional[Dict]:
        """One JSON-RPC message in, its response out (None for notifications)."""
        if not isinstance(msg, dict) or msg.get("jsonrpc") != "2.0" or not isinstance(msg.get("method"), str):
            return _error(msg.get("id") if isinstance(msg, dict) else None, -32600, "Invalid request")
        method, mid = msg["method"], msg.get("id")
        if "id" not in msg:
            return None  # notifications (initialized, cancelled, ...) need no answer
        params = msg.get("params") or {}
        if method == "initialize":
            asked = params.get("protocolVersion") if isinstance(params, dict) else None
            return _result(mid, {
                "protocolVersion": asked if asked in PROTOCOL_VERSIONS else PROTOCOL_VERSIONS[0],
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": SERVER_INFO,
                "instructions": "Read the user's meeting notes from Steno. Find a note with list_notes "
                                "or search_notes, then read it with get_note.",
            })
        if method == "ping":
            return _result(mid, {})
        settings = self.settings()
        if method == "tools/list":
            return _result(mid, {"tools": [_public(t) for t in self._tools(bool(settings.get("allow_changes")))]})
        if method == "tools/call":
            return _result(mid, self._call(params, settings))
        return _error(mid, -32601, f"Method not found: {method}")

    def _call(self, params: Dict, settings: Dict) -> Dict:
        name = params.get("name") if isinstance(params, dict) else None
        args = params.get("arguments") if isinstance(params, dict) else None
        args = args if isinstance(args, dict) else {}
        if not settings.get("enabled"):
            return _text(OFF_MESSAGE, error=True)
        tool = next((t for t in READ_TOOLS + CHANGE_TOOLS if t["name"] == name), None)
        if tool is None:
            return _text(f"Unknown tool: {name}", error=True)
        if tool in CHANGE_TOOLS and not settings.get("allow_changes"):
            return _text(CHANGES_OFF_MESSAGE, error=True)
        try:
            out = tool["run"](self.notes, args)
        except ToolError as e:
            return _text(str(e), error=True)
        except Exception as e:  # never crash the stream over one call
            return _text(f"Steno could not do that ({type(e).__name__}).", error=True)
        return {"content": [{"type": "text", "text": json.dumps(out, ensure_ascii=False, indent=1)}],
                "structuredContent": out, "isError": False}


def _text(message: str, error: bool = False) -> Dict:
    return {"content": [{"type": "text", "text": message}], "isError": error}


def _result(mid, result) -> Dict:
    return {"jsonrpc": "2.0", "id": mid, "result": result}


def _error(mid, code: int, message: str) -> Dict:
    return {"jsonrpc": "2.0", "id": mid, "error": {"code": code, "message": message}}


def serve(server: Server, stdin=None, stdout=None) -> None:
    """Newline-delimited JSON-RPC over stdio until stdin closes."""
    stdin = stdin or sys.stdin
    stdout = stdout or sys.stdout
    for line in stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except ValueError:
            reply = _error(None, -32700, "Parse error")
        else:
            if isinstance(msg, list):  # a batch
                replies = [r for r in (server.handle(m) for m in msg) if r is not None]
                reply = replies or None
            else:
                reply = server.handle(msg)
        if reply is not None:
            stdout.write(json.dumps(reply, ensure_ascii=False) + "\n")
            stdout.flush()
