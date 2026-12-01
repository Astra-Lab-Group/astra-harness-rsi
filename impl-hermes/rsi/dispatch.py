"""Dispatch an accepted improvement to a harness instance.

The primary decides; the harness executes. Accepting a report is not the same as
knowing what to change, so the dispatch message carries the pattern, the
evidence references and the verification requirements — never a patch. The
receiving instance produces the change in a development copy and proves it
against a pre-registered validation set.

Transport is A2A (a handoff, not a dispatch of work to be executed on our
behalf), which is why this module speaks the peer's message API rather than ACP.
"""

from __future__ import annotations

import importlib
import logging
from dataclasses import dataclass
from datetime import datetime, timezone

logger = logging.getLogger(__name__)

IMPROVE_TAG = "rsi-improve"


@dataclass
class DispatchTarget:
    """Where an improvement request goes."""

    agent: str
    reason: str


def _escape(value: str) -> str:
    return (value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
            .replace('"', "&quot;"))


def render_improve_message(request_id: str, agent: str, pattern: dict,
                           hypothesis: str | None, suggestion: str | None,
                           evidence: list[str], validation: dict) -> str:
    """Render the handoff payload for a harness instance."""
    now = datetime.now(timezone.utc).isoformat()
    evidence_xml = "".join(f"<sessionRef>{_escape(ref)}</sessionRef>" for ref in evidence)
    return (
        f'<{IMPROVE_TAG} schema="1" request-id="{_escape(request_id)}" '
        f'from="{_escape(agent)}" at="{_escape(now)}">'
        "<pattern "
        f'stage="{_escape(pattern.get("stage", ""))}" '
        f'category="{_escape(pattern.get("category", ""))}" '
        f'subject="{_escape(pattern.get("subject", ""))}" '
        f'count="{int(pattern.get("count", 0))}"/>'
        + (f"<hypothesis>{_escape(hypothesis)}</hypothesis>" if hypothesis else "")
        + (f"<suggestion>{_escape(suggestion)}</suggestion>" if suggestion else "")
        + (f"<evidence>{evidence_xml}</evidence>" if evidence_xml else "")
        + "<requirements>"
        "<rule>produce a diff, not a claim</rule>"
        "<rule>validate against a pre-registered set; fresh is preferred</rule>"
        f"<rule>minimum samples: {int(validation.get('min_samples', 10))}</rule>"
        "<rule>pass must not fall; tokens and latency regress within budget</rule>"
        "<rule>the verification suite is not yours to change in this commit</rule>"
        "</requirements>"
        f"</{IMPROVE_TAG}>"
    )


def resolve_target(config: dict | None = None) -> DispatchTarget:
    """Pick where accepted improvements go.

    Configured explicitly (`rsi.improve_agent`) or discovered from the A2A peer
    list: the first peer that declares an improvement capability. A bare
    ``http(s)://`` value is treated as a URL by the A2A client.
    """
    cfg = config or {}
    configured = str(cfg.get("rsi.improve_agent", "")).strip()
    if configured:
        return DispatchTarget(configured, "configured as rsi.improve_agent")
    try:
        a2a_tools = _a2a_tools()
        peers = a2a_tools._configured_peers()
        for name, entry in peers.items():
            capabilities = entry.get("capabilities") or []
            if any(str(cap).lower() in {"rsi", "rsi-improve", "harness-rsi"} for cap in capabilities):
                return DispatchTarget(name, "declares the rsi-improve capability")
        if peers:
            first = next(iter(peers))
            return DispatchTarget(first, "only configured A2A peer")
    except Exception as exc:
        logger.warning("rsi: target discovery failed: %s", exc)
    raise RuntimeError(
        "rsi: no improvement target — set rsi.improve_agent or configure an A2A peer"
    )


def dispatch(request_id: str, agent: str, pattern: dict, hypothesis: str | None,
             suggestion: str | None, evidence: list[str],
             config: dict | None = None) -> dict:
    """Send the improvement handoff and report what happened."""
    target = resolve_target(config)
    cfg = config or {}
    validation = {"min_samples": int(cfg.get("rsi.min_samples", 10))}
    message = render_improve_message(
        request_id, agent, pattern, hypothesis, suggestion, evidence, validation)
    try:
        a2a_tools = _a2a_tools()
        peer = a2a_tools._resolve_peer(target.agent)
        if peer is None:
            raise RuntimeError(f"rsi: unknown A2A peer {target.agent!r}")
        result = a2a_tools._send_task("rsi", peer, message, context_id="")
        return {
            "dispatched_to": target.agent,
            "why": target.reason,
            "state": result.get("state", ""),
            "task_id": result.get("task_id", ""),
            "reply": result.get("reply", ""),
        }
    except Exception as exc:
        logger.warning("rsi: dispatch to %s failed: %s", target.agent, exc)
        return {
            "dispatched_to": target.agent,
            "why": target.reason,
            "error": str(exc),
            "message": message,
        }
