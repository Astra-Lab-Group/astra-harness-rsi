"""Persistent state for the primary's RSI inbox and decision log.

Requests arrive over A2A and must survive a restart: a report that vanished
because the primary was mid-upgrade is exactly when it mattered most. Decisions
are appended as S-expression lines so the file stays reviewable and the record of
what the primary decided is never rewritten.
"""

from __future__ import annotations

import json
import os
import tempfile
from datetime import datetime, timezone
from pathlib import Path

from . import config
from .model import Decision


def default_workdir() -> Path:
    """Where this agent keeps its RSI state."""
    return config.workdir()


def decisions_path(workdir: Path | None = None) -> Path:
    """Path to the append-only decision log."""
    return (workdir or default_workdir()) / "rsi" / "decisions.scm"


def pending_path(workdir: Path | None = None) -> Path:
    """Path to the pending-request inbox."""
    return (workdir or default_workdir()) / "rsi" / "pending.scm"


def observations_path(workdir: Path | None = None) -> Path:
    """Directory holding this agent's observation segments."""
    return (workdir or default_workdir()) / "rsi" / "observations"


def _quote(value: str) -> str:
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'


def _append(path: Path, line: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as handle:
        handle.write(line + "\n")


def record_decision(decision: Decision, workdir: Path | None = None) -> Path:
    """Append one decision, keeping the history intact."""
    path = decisions_path(workdir)
    line = (
        f"(decision (request-id {_quote(decision.request_id)}) "
        f"(verdict {decision.verdict}) (reason {_quote(decision.reason)}) "
        f"(at {_quote(decision.decided_at.isoformat())}))"
    )
    _append(path, line)
    return path


def remember_pending(agent: str, payload: str, workdir: Path | None = None) -> Path:
    """Queue one received request until the primary reviews it."""
    path = pending_path(workdir)
    encoded = json.dumps({"agent": agent, "received_at": datetime.now(timezone.utc).isoformat(),
                          "payload": payload}, ensure_ascii=False)
    line = f"(pending (payload {_quote(encoded)}))"
    _append(path, line)
    return path


def read_pending(workdir: Path | None = None) -> list[dict]:
    """Read queued requests; a malformed line is skipped, not fatal."""
    path = pending_path(workdir)
    if not path.is_file():
        return []
    entries: list[dict] = []
    for raw in path.read_text(encoding="utf-8").splitlines():
        match = raw.strip()
        if not match.startswith("(pending "):
            continue
        start = match.find('(payload "')
        if start == -1:
            continue
        body = match[start + len('(payload "'):]
        if body.endswith('"))'):
            body = body[:-3]
        try:
            entries.append(json.loads(body.replace('\\"', '"').replace("\\\\", "\\")))
        except json.JSONDecodeError:
            continue
    return entries


def clear_pending(workdir: Path | None = None) -> None:
    """Drop the inbox after a review pass, atomically."""
    path = pending_path(workdir)
    if not path.is_file():
        return
    handle, temporary = tempfile.mkstemp(dir=str(path.parent), prefix=".pending-", suffix=".tmp")
    os.close(handle)
    Path(temporary).write_text(
        ";; RSI pending inbox — drained by rsi_review.\n", encoding="utf-8")
    os.replace(temporary, path)
