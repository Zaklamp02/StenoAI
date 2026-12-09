"""Back up everything a user made to one zip, and restore from one.

A backup holds ``manifest.json`` plus the notes (``output/``), transcripts
(``transcripts/``), optionally the recordings (``recordings/``), the folders
(``folders.json``), the word list, the chats and the custom note templates.

Restoring only adds: a file that is already here is never changed, folders,
chats and templates are added by id when missing, and word-list lines when
missing. So restoring the same backup twice, or a backup from another
computer, never loses or overwrites anything.

Deliberately left out: settings and API keys (``config.json`` and the
encrypted key files are tied to this computer), voice data (voice profiles
and each meeting's ``_speakers.json`` voice embeddings: biometric data the
user enables per computer) and caches, logs and models.

Idea from Yogurt (FrigadeHQ/yogurt, app/src/main/backup.ts, MIT).
"""

from __future__ import annotations

import json
import logging
import os
import shutil
import tempfile
import zipfile
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
from typing import Callable, Dict, Optional

logger = logging.getLogger(__name__)

BACKUP_FORMAT = 1
APP = "stenoai"

# Folders inside the storage root a backup carries, in zip order.
NOTE_DIRS = ("output", "transcripts")
RECORDINGS_DIR = "recordings"
# Small files in the user-data dir, merged on restore (see _MERGERS).
CHATS_FILE = "chat_sessions_v2.json"
WORDLIST_FILE = "wordlist.txt"
FOLDERS_FILE = "folders.json"
TEMPLATES_FILE = "templates.json"  # custom_templates from config.json

# Already-compressed audio gains nothing from deflate.
_STORED_SUFFIXES = {".m4a", ".mp3", ".ogg", ".opus", ".webm", ".caf", ".flac", ".aac"}
# Never pack these, wherever they turn up.
_SKIP_NAMES = {".DS_Store", "Thumbs.db"}
_SKIP_SUFFIXES = {".lock", ".tmp", ".partial"}
# Each meeting's speaker clusters carry voice embeddings: voice data stays on
# the computer it was made on, like voice profiles.
_SKIP_NAME_ENDINGS = ("_speakers.json",)


class BackupError(Exception):
    """A backup that cannot be read or written. ``code`` is for the UI."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def _dirs():
    from src.config import get_data_dirs, get_user_data_dir
    data = get_data_dirs()
    return data, data["output"].parent, get_user_data_dir()


def _note_count(output_dir: Path) -> int:
    if not output_dir.is_dir():
        return 0
    return sum(1 for p in output_dir.iterdir()
               if p.is_file() and (p.name.endswith("_summary.md") or p.name.endswith("_summary.json")))


def _packable(path: Path) -> bool:
    return (path.is_file() and not path.is_symlink() and path.name not in _SKIP_NAMES
            and path.suffix not in _SKIP_SUFFIXES and not path.name.endswith(_SKIP_NAME_ENDINGS))


def _walk(root: Path):
    if not root.is_dir():
        return
    for dirpath, dirnames, filenames in os.walk(root, followlinks=False):
        dirnames[:] = sorted(d for d in dirnames if not (Path(dirpath) / d).is_symlink())
        for name in sorted(filenames):
            p = Path(dirpath) / name
            if _packable(p):
                yield p


def estimate(include_recordings: bool = True) -> Dict:
    """Notes count and bytes a backup would hold, for the UI."""
    data, _storage, _user = _dirs()
    size = {key: sum(p.stat().st_size for p in _walk(data[key])) for key in (*NOTE_DIRS, RECORDINGS_DIR)}
    return {
        "notes": _note_count(data["output"]),
        "notes_bytes": size["output"] + size["transcripts"],
        "recordings_bytes": size[RECORDINGS_DIR],
        "total_bytes": size["output"] + size["transcripts"] + (size[RECORDINGS_DIR] if include_recordings else 0),
    }


def _custom_templates() -> list:
    from src.config import get_config
    raw = get_config()._config.get("custom_templates", [])
    return [t for t in raw if isinstance(t, dict) and t.get("id")] if isinstance(raw, list) else []


def export_backup(dest: Path, include_recordings: bool = True, app_version: str = "",
                  progress: Optional[Callable[[int, int], None]] = None) -> Dict:
    """Write the backup zip to ``dest`` (via a temp file, so a half-written
    zip never sits at the destination). Returns the manifest."""
    dest = Path(dest)
    data, storage, user = _dirs()
    keys = (*NOTE_DIRS, RECORDINGS_DIR) if include_recordings else NOTE_DIRS
    files = [(f"{key}/{p.relative_to(data[key]).as_posix()}", p) for key in keys for p in _walk(data[key])]
    manifest = {
        "format": BACKUP_FORMAT,
        "app": APP,
        "app_version": app_version,
        "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "notes": _note_count(data["output"]),
        "includes_recordings": bool(include_recordings),
    }
    dest.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".stenoai-backup-", suffix=".zip", dir=str(dest.parent))
    os.close(fd)
    try:
        # strict_timestamps=False: a file dated before 1980 (an mtime of 0
        # from some tools) is stored as 1980 instead of failing the backup.
        with zipfile.ZipFile(tmp, "w", compression=zipfile.ZIP_DEFLATED, allowZip64=True,
                             strict_timestamps=False) as z:
            z.writestr("manifest.json", json.dumps(manifest, indent=2))
            for name, src in ((FOLDERS_FILE, storage / FOLDERS_FILE), (CHATS_FILE, user / CHATS_FILE),
                              (WORDLIST_FILE, user / WORDLIST_FILE)):
                if _packable(src):
                    z.write(src, name)
            z.writestr(TEMPLATES_FILE, json.dumps({"custom_templates": _custom_templates()}, indent=2))
            for i, (name, src) in enumerate(files, start=1):
                stored = src.suffix.lower() in _STORED_SUFFIXES
                z.write(src, name, compress_type=zipfile.ZIP_STORED if stored else zipfile.ZIP_DEFLATED)
                if progress:
                    progress(i, len(files))
        os.replace(tmp, dest)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise
    return manifest


def _safe_member(name: str) -> Optional[str]:
    """The member's relative path if it may be restored, else None: only the
    known top-level names and folders, no absolute paths, no ``..``."""
    if "\\" in name or name.startswith("/") or (len(name) > 1 and name[1] == ":"):
        return None
    parts = PurePosixPath(name).parts
    if not parts or any(p in ("", ".", "..") for p in parts):
        return None
    if len(parts) == 1:
        return name if name in (FOLDERS_FILE, CHATS_FILE, WORDLIST_FILE, TEMPLATES_FILE, "manifest.json") else None
    return name if parts[0] in (*NOTE_DIRS, RECORDINGS_DIR) else None


def read_manifest(z: zipfile.ZipFile) -> Dict:
    try:
        manifest = json.loads(z.read("manifest.json"))
    except (KeyError, ValueError):
        raise BackupError("invalid", "This file is not a Steno backup.")
    if not isinstance(manifest, dict):
        raise BackupError("invalid", "This file is not a Steno backup.")
    fmt = manifest.get("format")
    if manifest.get("app") != APP or not isinstance(fmt, int) or fmt < 1:
        raise BackupError("invalid", "This file is not a Steno backup.")
    if fmt > BACKUP_FORMAT:
        raise BackupError("newer", "This backup was made by a newer version of Steno. Update Steno to restore it.")
    return manifest


def _json_member(z: zipfile.ZipFile, name: str):
    try:
        return json.loads(z.read(name))
    except (KeyError, ValueError):
        return None


def _merge_safely(merge, *args) -> int:
    try:
        return merge(*args)
    except Exception as e:
        logger.warning(f"Backup restore: {getattr(merge, '__name__', 'merge')} skipped: {type(e).__name__}")
        return 0


def _merge_folders(z, storage: Path) -> int:
    theirs = _json_member(z, FOLDERS_FILE)
    if not isinstance(theirs, dict) or not isinstance(theirs.get("folders"), list):
        return 0
    from src.folders import get_folders_manager
    mgr = get_folders_manager()
    added = 0

    def merge(data):
        nonlocal added
        added = 0
        have = {f.get("id") for f in data["folders"]}
        for f in theirs["folders"]:
            if isinstance(f, dict) and isinstance(f.get("id"), str) and isinstance(f.get("name"), str) \
                    and f["id"] not in have:
                data["folders"].append({**f, "order": len(data["folders"])})
                have.add(f["id"])
                added += 1
        return True if added else None  # None: nothing to write

    mgr._update(merge)
    return added


def _merge_chats(z, user: Path, output_dir: Path) -> int:
    theirs = _json_member(z, CHATS_FILE)
    if not isinstance(theirs, dict) or not isinstance(theirs.get("sessions"), list):
        return 0
    path = user / CHATS_FILE
    try:
        mine = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"sessions": []}
    except ValueError:
        return 0  # never overwrite a chats file we cannot read
    if not isinstance(mine, dict) or not isinstance(mine.get("sessions"), list):
        return 0
    have = {s.get("id") for s in mine["sessions"] if isinstance(s, dict)}
    new = [s for s in theirs["sessions"] if isinstance(s, dict) and s.get("id") and s.get("id") not in have]
    # A chat names its note by absolute path, which differs on another
    # computer or user account: point it at the same note here.
    for chat in new:
        note = chat.get("summaryFile")
        if isinstance(note, str) and note:
            chat["summaryFile"] = str(output_dir / PurePosixPath(note.replace("\\", "/")).name)
    if new:
        from src.config import _atomic_write_json
        mine["sessions"].extend(new)
        _atomic_write_json(path, mine)
    return len(new)


def _merge_wordlist(z, user: Path) -> int:
    try:
        theirs = z.read(WORDLIST_FILE).decode("utf-8", errors="replace").splitlines()
    except KeyError:
        return 0
    path = user / WORDLIST_FILE
    mine = path.read_text(encoding="utf-8").splitlines() if path.exists() else []
    have = {ln.strip().casefold() for ln in mine if ln.strip()}
    new = []
    for ln in theirs:
        key = ln.strip().casefold()
        if key and key not in have:
            new.append(ln.rstrip())
            have.add(key)
    if new:
        from src.config import _atomic_write_text
        _atomic_write_text(path, "\n".join([*mine, *new]).strip("\n") + "\n")
    return len(new)


def _merge_templates(z) -> int:
    theirs = _json_member(z, TEMPLATES_FILE)
    items = theirs.get("custom_templates") if isinstance(theirs, dict) else None
    if not isinstance(items, list):
        return 0
    from src import templates as _templates
    from src.config import get_config
    config = get_config()
    custom = config._config.setdefault("custom_templates", [])
    have = {c.get("id") for c in custom} | set(_templates.BUILTIN_TEMPLATES)
    valid_langs = set(config.SUPPORTED_LANGUAGES.keys()) | {"auto"}
    added = 0
    for t in items:
        if not isinstance(t, dict) or t.get("id") in have or not isinstance(t.get("id"), str):
            continue
        ok, _err = _templates.validate_template(t, valid_langs)
        if not ok:
            continue
        custom.append({k: t[k] for k in ("id", "name", "icon", "prompt", "language", "format") if k in t})
        have.add(t["id"])
        added += 1
    if added:
        config._save()
    return added


def import_backup(src: Path, progress: Optional[Callable[[int, int], None]] = None) -> Dict:
    """Add what the backup has and this computer does not. Returns counts."""
    src = Path(src)
    if not zipfile.is_zipfile(src):
        raise BackupError("invalid", "This file is not a Steno backup.")
    data, storage, user = _dirs()
    with zipfile.ZipFile(src) as z:
        manifest = read_manifest(z)
        members = [m for m in z.infolist() if not m.is_dir()]
        files = []
        for m in members:
            rel = _safe_member(m.filename)
            if rel is None:
                raise BackupError("invalid", "This backup contains a file Steno will not restore.")
            parts = PurePosixPath(rel).parts
            if len(parts) > 1:
                files.append((m, data[parts[0]].joinpath(*parts[1:])))
        added = skipped = notes_added = 0
        for i, (m, target) in enumerate(files, start=1):
            if target.exists() or target.is_symlink():
                skipped += 1
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                fd, tmp = tempfile.mkstemp(prefix=".restore-", dir=str(target.parent))
                try:
                    with os.fdopen(fd, "wb") as out, z.open(m) as inp:
                        shutil.copyfileobj(inp, out, 1024 * 1024)
                    # Never replace a file that appeared meanwhile. A volume
                    # without hard links falls back to a checked rename.
                    try:
                        os.link(tmp, target)
                    except FileExistsError:
                        raise
                    except OSError:
                        if target.exists():
                            raise FileExistsError(str(target))
                        os.replace(tmp, target)
                    added += 1
                    if target.parent == data["output"] and (
                            target.name.endswith("_summary.md") or target.name.endswith("_summary.json")):
                        notes_added += 1
                except FileExistsError:
                    skipped += 1
                finally:
                    try:
                        os.unlink(tmp)
                    except OSError:
                        pass
            if progress:
                progress(i, len(files))
        result = {
            "notes_added": notes_added,
            "notes_in_backup": manifest.get("notes"),
            "files_added": added,
            "files_skipped": skipped,
            # The notes are in by now: a merge that fails adds nothing
            # rather than reporting the whole restore as failed.
            "folders_added": _merge_safely(_merge_folders, z, storage),
            "chats_added": _merge_safely(_merge_chats, z, user, data["output"]),
            "words_added": _merge_safely(_merge_wordlist, z, user),
            "templates_added": _merge_safely(_merge_templates, z),
        }
    return result
