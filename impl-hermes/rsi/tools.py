"""The two tools the primary uses to run RSI.

``rsi_review`` surfaces what arrived and what it means; ``rsi_decide`` records
the answer. Neither one edits a skill — improvement happens on the harness side,
in a development copy, with verification. That separation is the point: the
primary decides, the harness executes.
"""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from . import store
from .model import Decision, Policy
from .protocol import parse_request, render_decision

REVIEW_SCHEMA = {
    "name": "rsi_review",
    "description": (
        "List the self-improvement reports that arrived from harness instances. "
        "Each report is a recurring failure pattern with counts and an optional "
        "hypothesis. Returns an empty list when nothing is pending."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "include_drained": {
                "type": "boolean",
                "description": "Accepted for symmetry; the inbox is drained by a decision, not by reading.",
            },
        },
    },
}

DECIDE_SCHEMA = {
    "name": "rsi_decide",
    "description": (
        "Record the decision for one self-improvement report: accept it (the "
        "harness side will produce and verify the change), defer it (needs more "
        "evidence), or reject it (not a harness defect). Requires a reason."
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


def review(config: dict | None = None) -> list[dict]:
    """Return the pending reports, annotated with whether each is actionable."""
    policy = _policy(config)
    now = datetime.now(timezone.utc)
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
    """Record one decision and return the payload for the return leg."""
    if verdict not in ("accepted", "deferred", "rejected"):
        raise ValueError(f"rsi_decide: unknown verdict {verdict!r}")
    workdir = _workdir(config)
    decision = Decision(request_id=request_id, verdict=verdict, reason=reason)
    path = store.record_decision(decision, workdir)
    return {
        "verdict": verdict,
        "recorded_at": str(path),
        "reply": render_decision(request_id, verdict, reason, decision.decided_at.isoformat()),
        "next": (
            "Dispatch the improvement to a harness instance that can produce and "
            "verify it; this plugin does not edit skills."
            if verdict == "accepted" else
            "Deferred — the pattern stays recorded and may be re-raised when it recurs."
            if verdict == "deferred" else
            "Rejected — record stands so the same pattern is not re-filed blindly."
        ),
    }


def handle_review(**arguments) -> dict:
    """Tool handler for ``rsi_review``."""
    return {"reports": review()}


def handle_decide(request_id: str, verdict: str, reason: str, **_) -> dict:
    """Tool handler for ``rsi_decide``."""
    return decide(request_id, verdict, reason)
