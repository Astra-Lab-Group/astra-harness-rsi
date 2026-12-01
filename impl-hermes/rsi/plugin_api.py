"""The RSI plugin's backend namespace: `/api/plugins/rsi`.

The desktop plugin SDK talks to this namespace only (see
`website/docs/developer-guide/desktop-plugin-sdk.md`). It exposes exactly what
the window needs and nothing more: the current state, the pending reports, and
one decision route.

The window never decides whether a report is actionable — `review()` applies the
thresholds and the window displays the result. Two judgements would eventually
disagree, and the operator would be left believing they approved something that
never took effect.
"""

from __future__ import annotations

from typing import Any

from . import config, store, tools


def register(plugin_api: Any) -> None:
    """Register the routes the desktop plugin calls.

    @param plugin_api - the host's per-plugin API object.
    """
    plugin_api.get("/state", state)
    plugin_api.get("/reports", reports)
    plugin_api.post("/decide", decide)


def state() -> dict:
    """What the status chip shows."""
    from .protocol import parse_request

    pending = store.read_pending()
    valid = [parse_request(entry.get("payload", "")) for entry in pending]
    parsed = [request for request in valid if request is not None]
    return {
        "pending": len(parsed),
        "observing": len({_signature_key(request) for request in parsed}),
        "frozen": config.frozen(),
        "reason": config.reason() if config.frozen() else "",
    }


def _signature_key(request: Any) -> str:
    signature = request.pattern.signature
    return f"{signature.stage}\x00{signature.category}\x00{signature.subject}"


def reports() -> list[dict]:
    """The pending reports, exactly as the review tool returns them."""
    return tools.review()


def decide(payload: dict) -> dict:
    """Record one decision.

    @param payload - ``{request_id, verdict, reason}`` from the window.
    @returns the decision result.
    """
    request_id = str(payload.get("request_id", ""))
    verdict = str(payload.get("verdict", ""))
    reason = str(payload.get("reason", "")).strip()
    if not request_id:
        raise ValueError("rsi: request_id is required")
    if not reason:
        # A rejection without a reason cannot be revisited on its merits.
        raise ValueError("rsi: a reason is required for every decision")
    return tools.decide(request_id, verdict, reason)
