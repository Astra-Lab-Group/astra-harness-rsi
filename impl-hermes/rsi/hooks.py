"""Platform hooks: observation and the advisory note.

Observation is fail-open in the strongest sense — a hook that raises must not
affect the tool call it observed. Every entry point therefore swallows and logs.
"""

from __future__ import annotations

import logging
import os

logger = logging.getLogger(__name__)


def _workdir():
    """Where this agent keeps its RSI state."""
    from . import store

    configured = os.environ.get("HERMES_RSI_WORKDIR", "").strip()
    return store.Path(configured).expanduser() if configured else store.default_workdir()


def _agent_name() -> str:
    """Instance name; the configured value wins, else the Hermes profile name."""
    return (os.environ.get("HERMES_RSI_AGENT", "").strip()
            or os.environ.get("HERMES_PROFILE", "").strip()
            or "hermes")


def on_post_tool_call(tool_name: str = "", status: str = "", **kwargs):
    """Observe one tool outcome when it failed."""
    try:
        from . import observe

        observe.observe_tool_call(
            tool_name or "unknown", status or "",
            message=str(kwargs.get("error") or kwargs.get("message") or ""),
            session_ref=kwargs.get("session_id") or kwargs.get("task_id"),
            workdir=_workdir(), agent=_agent_name(),
        )
    except Exception as exc:  # observation must never affect the call it observed
        logger.debug("rsi: observation skipped: %s", exc)
    return None


def on_session_end(completed: bool = True, interrupted: bool = False,
                   reason: str = "", **kwargs):
    """Observe an unfinished session."""
    try:
        from . import observe

        observe.observe_session_end(
            completed=completed, interrupted=interrupted, reason=reason,
            session_ref=kwargs.get("session_id"), workdir=_workdir(),
            agent=_agent_name(),
        )
    except Exception as exc:
        logger.debug("rsi: session observation skipped: %s", exc)
    return None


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
