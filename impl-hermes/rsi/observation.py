"""Segment storage on the platform side.

Same on-disk shape as the harness implementation: bounded XML segments under
`rsi/observations/`, one writer per instance directory. Kept separate from the
plugin modules so the storage rules (segment naming, single-line notes) live in
one place.
"""

from __future__ import annotations

from pathlib import Path


def observation_dir(workdir: Path) -> Path:
    """Directory holding one instance's observation segments."""
    return workdir / "rsi" / "observations"


def segment_path(workdir: Path) -> Path:
    """Segment receiving new records: one file per UTC hour."""
    from datetime import datetime, timezone

    hour = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H")
    directory = observation_dir(workdir)
    directory.mkdir(parents=True, exist_ok=True)
    return directory / f"{hour}.xml"


def append_segment(workdir: Path, agent: str, document: str) -> Path:
    """Write one observation document as its own segment file.

    One record per file keeps the writer trivially append-only: no read, no
    rewrite, no chance of corrupting an existing record. Readers glob the
    directory instead of parsing a growing document.
    """
    import uuid

    directory = observation_dir(workdir)
    directory.mkdir(parents=True, exist_ok=True)
    hour = __import__("datetime").datetime.now(
        __import__("datetime").timezone.utc).strftime("%Y-%m-%dT%H")
    path = directory / f"{hour}-{uuid.uuid4().hex[:8]}.xml"
    path.write_text(document, encoding="utf-8")
    return path
