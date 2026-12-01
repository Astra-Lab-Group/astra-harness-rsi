"""A2A intake: turn an inbound RSI report into an inbox entry.

The gateway hands every inbound message to ``pre_gateway_dispatch`` before it
becomes an agent turn. An RSI report is not a conversation request — it is a
structured artefact that should be filed and reviewed on the agent's schedule,
not turned into a turn that competes with the operator's work.

So the hook does two things: file the report, then skip dispatch. When the
report is malformed or not an RSI report at all, the hook stays out of the way
and lets the message through unchanged — this capability never swallows
ordinary A2A traffic.
"""

from __future__ import annotations

import logging

logger = logging.getLogger(__name__)

REQUEST_TAG = "rsi-request"


def on_pre_gateway_dispatch(event=None, **_):
    """File RSI reports and keep them out of the conversation stream.

    Returns ``{"action": "skip", ...}`` for a filed report, otherwise ``None``
    so the gateway dispatches normally.
    """
    if event is None:
        return None
    try:
        text = getattr(event, "text", "") or ""
        if REQUEST_TAG not in text:
            return None
        source = getattr(event, "source", None)
        platform = getattr(getattr(source, "platform", None), "value", None)
        if platform != "a2a":
            # An operator pasting a report into chat is welcome to do so; it is
            # just not the intake path.
            return None
        from . import store
        from .protocol import parse_request

        request = parse_request(text)
        if request is None:
            logger.warning("rsi: inbound report did not parse; passing it through")
            return None
        store.remember_pending(request.agent or "unknown", text)
        logger.info("rsi: filed report %s from %s", request.id, request.agent)
        return {
            "action": "skip",
            "reason": f"rsi report {request.id} filed for review",
        }
    except Exception as exc:  # intake must never break the gateway
        logger.warning("rsi: intake hook failed: %s", exc)
        return None
