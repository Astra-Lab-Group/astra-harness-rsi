"""Observation on the platform side.

The harness observes its sessions; a Hermes primary observes its own tool calls.
Both produce the same record shape, so a single ledger can hold them — this
module maps platform statuses onto the contract's coarse categories rather than
inventing a private vocabulary.

The mapping is deliberately lossy. A signature is three fields because it has to
be cheap to write on every failure and coarse enough that two different causes do
not hide behind one another; carrying the raw error message would do the
opposite.
"""

from __future__ import annotations

import re
import uuid
from datetime import datetime, timezone
from pathlib import Path

from . import store
from .model import Signature

#: Status vocabulary the platform reports, mapped to the contract's categories.
_STATUS_CATEGORIES = {
    "cancelled": "timeout",
    "interrupted": "timeout",
    "timeout": "timeout",
    "permission": "permission",
    "denied": "permission",
    "forbidden": "permission",
    "not_found": "not-found",
    "enoent": "not-found",
    "missing": "not-found",
}

#: Substrings that sharpen a generic error into a specific category.
_MESSAGE_HINTS = (
    (re.compile(r"assert", re.I), "assertion"),
    (re.compile(r"protocol|invalid|malformed", re.I), "protocol"),
    (re.compile(r"resource|memory|disk|quota", re.I), "resource"),
)

#: Statuses that mean "this did not work"; everything else is a success.
_FAILURE_STATUSES = frozenset(
    {"cancelled", "interrupted", "timeout", "permission", "denied", "forbidden",
     "not_found", "enoent", "missing", "error", "failed", "failure"}
)


def categorise(status: str, message: str = "") -> str:
    """Map a platform status (and optional message) to a contract category."""
    lowered = (status or "").strip().lower()
    if lowered in _STATUS_CATEGORIES:
        return _STATUS_CATEGORIES[lowered]
    for pattern, category in _MESSAGE_HINTS:
        if pattern.search(message or ""):
            return category
    if lowered in _FAILURE_STATUSES:
        return "other"
    return "other"


def is_failure(status: str) -> bool:
    """Whether a tool/session status represents a failure worth observing."""
    return (status or "").strip().lower() in _FAILURE_STATUSES


def observation_xml(agent: str, signature: Signature, *, at: str | None = None,
                    duration_ms: int | None = None, session_ref: str | None = None,
                    note: str | None = None) -> str:
    """Render one observation segment document holding a single record."""
    stamp = at or datetime.now(timezone.utc).isoformat()
    parts = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        f'<observations agent="{_escape(agent)}" schema="1">',
        f'  <obs id="{uuid.uuid4()}" at="{_escape(stamp)}">',
        f"    <stage>{_escape(signature.stage)}</stage>",
        f"    <category>{_escape(signature.category)}</category>",
        f"    <subject>{_escape(signature.subject)}</subject>",
    ]
    if duration_ms is not None:
        parts.append(f"    <durationMs>{int(duration_ms)}</durationMs>")
    if session_ref:
        parts.append(f"    <sessionRef>{_escape(session_ref)}</sessionRef>")
    if note:
        parts.append(f"    <note>{_escape(_single_line(note))}</note>")
    parts += ["  </obs>", "</observations>", ""]
    return "\n".join(parts)


def _escape(value: str) -> str:
    return (value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
            .replace('"', "&quot;"))


def _single_line(value: str) -> str:
    """Notes are one line and bounded; a multi-line note corrupts the segment."""
    return " ".join(value.split())[:200]


def record(agent: str, signature: Signature, workdir: Path | None = None, **options) -> Path:
    """Append one observation to the instance's segments."""
    from .observation import append_segment

    return append_segment(workdir or store.default_workdir(), agent,
                          observation_xml(agent, signature, **options))


def observe_tool_call(tool_name: str, status: str, *, message: str = "",
                      session_ref: str | None = None, workdir: Path | None = None,
                      agent: str = "") -> Path | None:
    """Observe one tool outcome; returns the segment path, or None on success."""
    if not is_failure(status):
        return None
    signature = Signature(stage="tool-call", category=categorise(status, message),
                          subject=f"tool:{tool_name}")
    return record(agent, signature, workdir, session_ref=session_ref, note=message)


def observe_session_end(*, completed: bool, interrupted: bool, reason: str = "",
                        session_ref: str | None = None, workdir: Path | None = None,
                        agent: str = "") -> Path | None:
    """Observe an unfinished session; returns the segment path, or None when complete."""
    if completed and not interrupted:
        return None
    status = "interrupted" if interrupted else (reason or "failed")
    signature = Signature(stage="other", category=categorise(status, reason),
                          subject="session")
    return record(agent, signature, workdir, session_ref=session_ref, note=reason)
