"""Session-start hook: surface pending reports without blocking on them.

A guard that refuses work would be wrong here — this is advisory. The hook only
notes how many reports are waiting, so the primary can raise the subject at a
natural moment instead of the agent being interrupted mid-task.
"""

from __future__ import annotations

import logging

logger = logging.getLogger(__name__)


def on_session_start(**_) -> str | None:
    """Return a short note when reports are pending, else nothing."""
    try:
        from . import store
        from .protocol import parse_request

        pending = store.read_pending()
        if not pending:
            return None
        parsed = [parse_request(entry.get("payload", "")) for entry in pending]
        valid = [request for request in parsed if request is not None]
        if not valid:
            return None
        subjects = sorted({request.pattern.signature.subject for request in valid})
        return (
            f"{len(valid)} self-improvement report(s) are waiting for review "
            f"({', '.join(subjects[:3])}{'…' if len(subjects) > 3 else ''}). "
            "Call rsi_review when convenient; nothing is blocked."
        )
    except Exception as exc:  # an advisory hook must never break a session
        logger.warning("rsi: session-start note failed: %s", exc)
        return None
