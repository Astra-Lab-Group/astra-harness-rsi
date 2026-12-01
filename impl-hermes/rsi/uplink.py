"""Sending a request upward from the platform side.

The primary observes its own tool calls and, when a pattern crosses the
threshold, sends it to whoever decides. In a single-primary deployment that may
be itself; in a constellation with a relay tier it is elsewhere. Either way the
transport is A2A, and a failed send leaves the observations in place so the next
evaluation retries them.

Requests are queued locally first, then sent. That ordering matters: a report
that was observed must never be lost because the network was down at the moment
the threshold crossed.
"""

from __future__ import annotations

import importlib
import logging
from dataclasses import dataclass

from .model import PatternStatistics, RsiRequest

logger = logging.getLogger(__name__)


def _a2a_tools():
    """Import the A2A plugin's client helpers from wherever the runtime put them."""
    for module in ("plugins.platforms.a2a.tools", "platforms.a2a.tools",
                   "hermes.plugins.platforms.a2a.tools", "a2a.tools"):
        try:
            return importlib.import_module(module)
        except Exception:
            continue
    raise RuntimeError("rsi: the A2A plugin's client helpers are not importable")


@dataclass
class UplinkResult:
    """Outcome of one delivery attempt."""

    delivered: bool
    peer: str
    task_id: str = ""
    state: str = ""
    error: str = ""


def render_request_xml(request: RsiRequest) -> str:
    """Render a request as the contract's XML payload."""
    from .protocol import _escape

    pattern = request.pattern
    signature = pattern.signature
    evidence = "".join(
        f"<sessionRef>{_escape(ref)}</sessionRef>" for ref in request.evidence)
    return (
        f'<rsi-request schema="1" id="{_escape(request.id)}" '
        f'agent="{_escape(request.agent)}" at="{_escape(request.at.isoformat())}">'
        "<pattern "
        f'stage="{_escape(signature.stage)}" '
        f'category="{_escape(signature.category)}" '
        f'subject="{_escape(signature.subject)}" '
        f'count="{pattern.count}" '
        f'firstAt="{_escape(pattern.first_at.isoformat())}" '
        f'lastAt="{_escape(pattern.last_at.isoformat())}" '
        f'baselineCount="{pattern.baseline_count}" '
        f'samples="{pattern.samples}"/>'
        + (f"<hypothesis>{_escape(request.hypothesis)}</hypothesis>"
           if request.hypothesis else "")
        + (f"<suggestion>{_escape(request.suggestion)}</suggestion>"
           if request.suggestion else "")
        + (f"<evidence>{evidence}</evidence>" if evidence else "")
        + "</rsi-request>"
    )


def send_request(request: RsiRequest, peer: str, config: dict | None = None) -> UplinkResult:
    """Deliver one request to a peer; a failure is returned, not raised."""
    payload = render_request_xml(request)
    try:
        tools = _a2a_tools()
        resolved = tools._resolve_peer(peer)
        if resolved is None:
            return UplinkResult(delivered=False, peer=peer, error=f"unknown A2A peer {peer!r}")
        result = tools._send_task("rsi", resolved, payload, context_id="")
        return UplinkResult(
            delivered=True, peer=peer,
            task_id=result.get("task_id", ""), state=result.get("state", ""),
        )
    except Exception as exc:
        logger.warning("rsi: uplink to %s failed: %s", peer, exc)
        return UplinkResult(delivered=False, peer=peer, error=str(exc))
