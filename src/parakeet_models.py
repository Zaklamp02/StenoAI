"""Parakeet model registry + installer.

Mirrors ``src/whisper_models.py`` so the Settings / Setup IPC handlers
can list both engines through one shape — name, size, description,
``is_installed`` — without branching on engine in the renderer.

The active model id comes from ``src.parakeet`` which dispatches
between the MLX backend (mac) and the ONNX backend (Windows / Linux).
The user-facing name and behaviour are the same on every platform;
only the underlying HuggingFace repo (and thus the on-disk size +
cache layout) differs. Sizes here reflect the int8-quantised ONNX
encoder on Windows and the published MLX snapshot on mac.
"""
from __future__ import annotations

import logging
import os
import sys
from pathlib import Path
from typing import Callable, Optional

from src.parakeet import DEFAULT_MODEL_ID  # platform-dispatched

logger = logging.getLogger(__name__)


SUPPORTED_PARAKEET_MODELS: dict[str, dict] = {
    DEFAULT_MODEL_ID: {
        "name": "Parakeet TDT v3",
        "size": "670MB" if sys.platform != "darwin" else "2.5GB",
        "description": (
            "Highest quality. Supports live transcription in English "
            "and 25 European languages — Spanish, French, German, "
            "Italian, Portuguese, Dutch, Russian, Polish, Czech, and "
            "16 others."
        ),
        "speed": "very fast",
        "quality": "excellent",
    },
}

_REQUIRED_SNAPSHOT_FILES: dict[str, tuple[str, ...]] = {
    "mlx-community/parakeet-tdt-0.6b-v3": (
        "config.json",
        "model.safetensors",
    ),
    "istupakov/parakeet-tdt-0.6b-v3-onnx": (
        "config.json",
        "encoder-model.int8.onnx",
        "decoder_joint-model.int8.onnx",
        "vocab.txt",
    ),
}



def _hf_cache_dir_for(model_id: str) -> Path:
    """HuggingFace hub cache directory for a given repo id.

    HF's on-disk layout is ``<hub>/models--<org>--<repo>/``. Resolution
    matches huggingface_hub's own precedence:

    1. ``HF_HUB_CACHE`` — newest, preferred env var.
    2. ``HUGGINGFACE_HUB_CACHE`` — older alias still honoured by HF.
    3. ``$HF_HOME/hub`` — when only the umbrella home is set.
    4. ``$XDG_CACHE_HOME/huggingface/hub`` (defaults to ``~/.cache``).

    Without HF_HUB_CACHE in the precedence chain, anyone using the
    modern env var would see ``is_installed`` falsely report False even
    after a successful download.
    """
    hub_cache = (
        os.environ.get("HF_HUB_CACHE")
        or os.environ.get("HUGGINGFACE_HUB_CACHE")
    )
    if not hub_cache:
        hf_home = os.environ.get("HF_HOME")
        if hf_home:
            hub_cache = str(Path(hf_home) / "hub")
        else:
            cache_home = Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache")
            hub_cache = str(cache_home / "huggingface" / "hub")
    folder_name = "models--" + model_id.replace("/", "--")
    return Path(hub_cache).expanduser() / folder_name


def cached_snapshot(model_id: str = DEFAULT_MODEL_ID) -> Path | None:
    """Find a complete snapshot, preferring the cached main revision.

    The installer pins files by commit, so refs/main can be missing or
    stale. Use the snapshot directory directly in both cases so existing
    installs can load offline without writing to the shared Hub cache.
    """
    required_files = _REQUIRED_SNAPSHOT_FILES.get(model_id)
    if required_files is None:
        return None

    cache_dir = _hf_cache_dir_for(model_id)
    try:
        main_revision = (cache_dir / "refs" / "main").read_text(encoding="utf-8").strip()
    except (OSError, UnicodeError):
        main_revision = None

    latest = None
    try:
        for snapshot in (cache_dir / "snapshots").iterdir():
            try:
                if not all(
                    (snapshot / name).is_file()
                    and (snapshot / name).stat().st_size > 0
                    for name in required_files
                ):
                    continue
                if snapshot.name == main_revision:
                    return snapshot
                candidate = (snapshot.stat().st_mtime_ns, snapshot)
                if latest is None or candidate > latest:
                    latest = candidate
            except OSError:
                continue
    except OSError:
        return None
    return latest[1] if latest is not None else None


def is_installed(model_id: str = DEFAULT_MODEL_ID) -> bool:
    return cached_snapshot(model_id) is not None


def disable_implicit_hf_token() -> None:
    """Never send an implicit HuggingFace token when pulling our bundled models.

    Parakeet's weights live in PUBLIC HF repos, so they download fine
    anonymously. But ``huggingface_hub`` auto-attaches an *implicit* token to
    every request — from ``HF_TOKEN`` / ``HUGGING_FACE_HUB_TOKEN`` in the
    environment or a cached ``~/.cache/huggingface/token``. The desktop app is
    spawned by Electron and inherits the user's shell environment, so a stray,
    expired, or wrong-account token turns an anonymous public download into an
    ``HTTP 401 Unauthorized`` (a HEAD on config.json 401s, then parakeet-mlx
    masks the real cause with a bogus local-path ``FileNotFoundError``).

    ``HF_HUB_DISABLE_IMPLICIT_TOKEN=1`` tells the hub to send NO token unless
    one is passed explicitly — which we never do for these public pulls — so
    they're always anonymous and can't be broken by the user's environment. We
    only decline to *send* the token; we never read, mutate, or delete it.

    Set this before importing the runtime because the Hub reads it at import
    time. Preserve explicit operator overrides.
    """
    os.environ.setdefault("HF_HUB_DISABLE_IMPLICIT_TOKEN", "1")


def download(
    model_id: str = DEFAULT_MODEL_ID,
    progress_callback: Optional[Callable[[dict], None]] = None,
) -> bool:
    """Fetch runtime files into the existing HF cache, then initialise the model.

    Progress reports completed files and, where the installed hub API supports
    it, bytes for the current file. When the Hub's metadata gives exact file
    sizes it also reports ``downloaded_bytes`` / ``total_bytes`` -- a measured
    percentage, never an estimate or ETA.
    """
    if model_id not in SUPPORTED_PARAKEET_MODELS:
        logger.error("Unknown Parakeet model: %s", model_id)
        return False

    try:
        emit = progress_callback or (lambda event: None)
        emit({"stage": "preparing"})
        if not is_installed(model_id):
            _download_snapshot(model_id, emit)
        emit({"stage": "loading"})
        from src.parakeet import ensure_loaded
        # The hub was imported during download. Setting HF_HUB_OFFLINE in
        # the loader's environment is now too late for its import-time flag.
        # This CLI operation must load the completed cache, not resolve main
        # online again while the UI says the download has finished.
        from huggingface_hub import constants
        from huggingface_hub.utils import _http
        reset_sessions = getattr(_http, "reset_sessions", lambda: None)
        was_offline = constants.HF_HUB_OFFLINE
        constants.HF_HUB_OFFLINE = True
        try:
            # requests-based hub releases cache the adapter at session creation.
            reset_sessions()
            ensure_loaded(model_id)
        finally:
            constants.HF_HUB_OFFLINE = was_offline
            reset_sessions()
        emit({"stage": "complete"})
        return True
    except Exception as e:
        # parakeet-mlx / onnx-asr fall back to treating the repo id as a local
        # path when the HuggingFace fetch fails, so the exception that reaches
        # here is often a misleading ``FileNotFoundError: '<repo_id>/config.json'``
        # that masks the real cause (an HTTP 401/403/network error logged
        # upstream by huggingface_hub). Detect that shape and point at the
        # likely culprits instead of parroting the bogus local path.
        masks_http_failure = isinstance(e, FileNotFoundError) and model_id in str(e)
        if masks_http_failure:
            logger.error(
                "Parakeet model download failed for %s: the HuggingFace fetch "
                "did not complete (see the HTTP log line above). Common causes: "
                "no network, or a stale/invalid HF_TOKEN in the environment "
                "(public models download anonymously — a bad token forces a 401). "
                "Underlying error: %s",
                model_id, e,
            )
        else:
            logger.error("Parakeet model download/load failed: %s", e)
        return False


def _download_snapshot(model_id: str, emit: Callable[[dict], None]) -> None:
    """Use HF's cache/resume/locking APIs, never a second model cache.

    Older hub releases lack per-file tqdm injection: they still report actual
    completed files. Newer releases expose byte callbacks for HTTP and Xet.
    """
    import inspect
    from tqdm.auto import tqdm

    disable_implicit_hf_token()
    from huggingface_hub import hf_hub_download

    files = _REQUIRED_SNAPSHOT_FILES[model_id]
    supports_progress = "tqdm_class" in inspect.signature(hf_hub_download).parameters
    # Pin the snapshot up front when the Hub says which one is current, so the
    # sizes and the downloads describe the same files. Otherwise the first
    # download resolves it, as before.
    revision, sizes = _snapshot_file_sizes(model_id, files)
    done_bytes = 0
    for index, filename in enumerate(files):
        base = {"stage": "downloading", "completed_files": index, "total_files": len(files)}
        if sizes:
            base.update(total_bytes=sum(sizes.values()), downloaded_bytes=done_bytes)
        emit(base)

        class DownloadProgress(tqdm):
            def __init__(self, *args, **kwargs):
                # Electron pipes stdout/stderr. Older hub versions otherwise
                # disable tqdm (and its callbacks) when no terminal is attached.
                kwargs.pop("name", None)
                kwargs["disable"] = False
                super().__init__(*args, **kwargs)

            def display(self, *args, **kwargs):
                # n includes resumed bytes; this is file progress, not network
                # throughput. Avoid deriving speed or ETA from cached bytes.
                if self.unit == "B":
                    event = {**base, "file_bytes": self.n}
                    if sizes:
                        event["downloaded_bytes"] = done_bytes + min(self.n, sizes[filename])
                    emit(event)

        kwargs = {"tqdm_class": DownloadProgress} if supports_progress else {}
        cached = hf_hub_download(model_id, filename, revision=revision, token=False, **kwargs)
        # The first file resolves main and writes its cache ref. Pin subsequent
        # files to that same snapshot so an upstream update cannot mix weights.
        if revision is None:
            revision = Path(cached).parent.name
        finished = {**base, "completed_files": index + 1}
        if sizes:
            done_bytes += sizes[filename]
            finished["downloaded_bytes"] = done_bytes
        emit(finished)


def _snapshot_file_sizes(
    model_id: str, files: tuple[str, ...]
) -> tuple[Optional[str], Optional[dict[str, int]]]:
    """The current snapshot revision and the exact byte size of each file in
    it, from the Hub's metadata, so progress can be a real percentage of the
    total rather than an estimate. ``(None, None)`` when the metadata calls are
    unavailable or fail -- progress then reports files and current-file bytes
    only, as before."""
    try:
        from huggingface_hub import HfApi
        api = HfApi()
        revision = api.model_info(model_id, token=False).sha
        infos = api.get_paths_info(model_id, list(files), revision=revision, token=False)
        sizes = {info.path: int(info.size) for info in infos}
    except Exception as e:  # metadata is a nicety; never fail the download for it
        logger.info("Parakeet download size lookup unavailable: %s", e)
        return None, None
    if not revision or set(sizes) != set(files) or any(size <= 0 for size in sizes.values()):
        return None, None
    return revision, sizes
