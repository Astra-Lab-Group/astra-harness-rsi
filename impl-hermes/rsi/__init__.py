"""rsi — recursive self-improvement for the constellation's primary agent.

The harness side observes and (in a development copy) improves. This plugin is
the primary's decision surface: it receives reports, shows what is actionable,
records the verdict, and hands the work back. It edits nothing itself, which
keeps the judge out of the improver's hands.

Observation never blocks a session: the session-start hook only mentions how
many reports are waiting.
"""

from __future__ import annotations

import logging

logger = logging.getLogger(__name__)


def register(ctx) -> None:
    """Wire the tools and the advisory hook."""
    try:
        from . import hooks, tools

        ctx.register_tool(
            name=tools.REVIEW_SCHEMA["name"], toolset="rsi",
            schema=tools.REVIEW_SCHEMA, handler=tools.handle_review,
            description=tools.REVIEW_SCHEMA["description"],
        )
        ctx.register_tool(
            name=tools.DECIDE_SCHEMA["name"], toolset="rsi",
            schema=tools.DECIDE_SCHEMA, handler=tools.handle_decide,
            description=tools.DECIDE_SCHEMA["description"],
        )
        ctx.register_hook("on_session_start", hooks.on_session_start)
        logger.info("rsi: registered rsi_review + rsi_decide and the session-start note")
    except Exception as exc:  # a broken plugin must not take the process down
        logger.error("rsi: registration failed: %s", exc)
