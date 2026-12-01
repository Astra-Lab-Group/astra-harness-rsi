"""The two tools the primary uses to run RSI.

``rsi_review`` surfaces what arrived and what it means; ``rsi_decide`` records
the answer and — when accepted — hands the work to a harness instance. Neither
one edits a skill: improvement happens where it can be verified.
"""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from . import store
from .dispatch import dispatch
from .model import Decision, Policy
from .protocol import parse_request, render_decision

REVIEW_SCHEMA = {
    "name": "rsi_review",
    "description": (
        "List the self-improvement reports that arrived from harness instances. "
        "Each report is a recurring failure pattern with counts, growth against "
        "the preceding period, and whether it crosses the policy thresholds. "
        "Returns an empty list when nothing is pending."
    ),
    "parameters": {"type": "object", "properties": {}},
}

DECIDE_SCHEMA = {
    "name": "rsi_decide",
    "description": (
        "Record the decision for one self-improvement report. Accepting hands "
        "the pattern to a harness instance that produces and verifies the change; "
        "this tool never edits skills itself. Requires a reason."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "request_id": {"type": "string", "description": "The report's id."},
            "verdict": {
                "type": "string",
                "enum": ["accepted", "deferred", "rejected"],
                "description": "What to do with the report.",
            },
            "reason": {
                "type": "string",
                "description": "Why — recorded in the ledger and returned to the sender.",
            },
        },
        "required": ["request_id", "verdict", "reason"],
    },
}


def _workdir(config: dict | None) -> Path:
    configured = (config or {}).get("rsi.workdir", "").strip()
    return Path(configured).expanduser() if configured else store.default_workdir()


def _policy(config: dict | None) -> Policy:
    cfg = config or {}
    return Policy(
        min_count=int(cfg.get("rsi.min_count", 5)),
        min_growth=float(cfg.get("rsi.min_growth", 3.0)),
        cooldown_hours=int(cfg.get("rsi.cooldown_hours", 48)),
    )


def _find_pending(request_id: str, config: dict | None) -> tuple[str, object] | None:
    """Locate a queued request payload and its parsed form."""
    for entry in store.read_pending(_workdir(config)):
        payload = entry.get("payload", "")
        request = parse_request(payload)
        if request is not None and request.id == request_id:
            return payload, request
    return None


def review(config: dict | None = None) -> list[dict]:
    """Return the pending reports, annotated with whether each is actionable."""
    from . import config as settings

    if settings.frozen():
        return []
    policy = _policy(config)
    reports: list[dict] = []
    for entry in store.read_pending(_workdir(config)):
        request = parse_request(entry.get("payload", ""))
        if request is None:
            continue
        pattern = request.pattern
        growth = (
            float("inf") if pattern.baseline_count == 0
            else pattern.count / pattern.baseline_count
        )
        actionable = pattern.count >= policy.min_count and growth >= policy.min_growth
        reports.append({
            "request_id": request.id,
            "agent": request.agent,
            "received_at": entry.get("received_at"),
            "signature": {
                "stage": pattern.signature.stage,
                "category": pattern.signature.category,
                "subject": pattern.signature.subject,
            },
            "count": pattern.count,
            "baseline_count": pattern.baseline_count,
            "growth": "new" if growth == float("inf") else round(growth, 2),
            "actionable": actionable,
            "hypothesis": request.hypothesis,
            "suggestion": request.suggestion,
            "evidence": request.evidence,
        })
    reports.sort(key=lambda item: (not item["actionable"], -item["count"]))
    return reports


def decide(request_id: str, verdict: str, reason: str, config: dict | None = None) -> dict:
    """Record one decision; on acceptance, hand the work to a harness instance."""
    from . import config as settings

    if settings.frozen():
        raise RuntimeError(settings.reason())
    if verdict not in ("accepted", "deferred", "rejected"):
        raise ValueError(f"rsi_decide: unknown verdict {verdict!r}")
    workdir = _workdir(config)
    decision = Decision(request_id=request_id, verdict=verdict, reason=reason)
    store.record_decision(decision, workdir)
    result = {
        "verdict": verdict,
        "reply": render_decision(request_id, verdict, reason, decision.decided_at.isoformat()),
    }
    if verdict != "accepted":
        result["next"] = (
            "Deferred — the report stays recorded and may be re-raised when the pattern recurs."
            if verdict == "deferred" else
            "Rejected — the record stands so the same pattern is not re-filed blindly."
        )
        return result

    located = _find_pending(request_id, config)
    if located is None:
        result["next"] = "Accepted, but the report is no longer queued; nothing was dispatched."
        return result
    _, request = located
    pattern = {
        "stage": request.pattern.signature.stage,
        "category": request.pattern.signature.category,
        "subject": request.pattern.signature.subject,
        "count": request.pattern.count,
    }
    result["dispatch"] = dispatch(
        request_id=request_id, agent=request.agent, pattern=pattern,
        hypothesis=request.hypothesis, suggestion=request.suggestion,
        evidence=list(request.evidence), config=config,
    )
    result["next"] = (
        "Accepted — the harness side now produces and verifies the change; "
        "the improvement lands in the ledger when it is adopted."
    )
    return result


def handle_review(**_arguments) -> dict:
    """Tool handler for ``rsi_review``."""
    return {"reports": review()}


def handle_decide(request_id: str, verdict: str, reason: str, **_) -> dict:
    """Tool handler for ``rsi_decide``."""
    return decide(request_id, verdict, reason)
