"""Parse and render the RSI wire format.

The transport is A2A, but the payload is the contract's XML — small, explicit,
and readable in the A2A task store without decoding a binary envelope.
"""

from __future__ import annotations

import re
from datetime import datetime
from xml.etree import ElementTree

from .model import PatternStatistics, RsiRequest, Signature

REQUEST_TAG = "rsi-request"


def _text(root: ElementTree.Element, path: str, default: str = "") -> str:
    node = root.find(path)
    return (node.text or default).strip() if node is not None else default


def _int(root: ElementTree.Element, path: str, default: int = 0) -> int:
    """Read an integer from an attribute or a child element."""
    raw = root.get(path) if root.get(path) is not None else _text(root, path)
    try:
        return int(raw)
    except (TypeError, ValueError):
        return default


def _attr(root: ElementTree.Element, name: str) -> str:
    """Read a string attribute, falling back to a child element of the same name."""
    value = root.get(name)
    return value if value is not None else _text(root, name)


def parse_request(payload: str) -> RsiRequest | None:
    """Parse one request out of an A2A part.

    Returns ``None`` when the payload is not a request — a caller may hand in any
    part from the envelope, and a non-RSI part is not an error.
    """
    try:
        root = ElementTree.fromstring(payload)
    except ElementTree.ParseError:
        return None
    if root.tag != REQUEST_TAG:
        return None
    pattern = root.find("pattern")
    if pattern is None:
        return None
    stage = pattern.get("stage", "")
    category = pattern.get("category", "")
    subject = pattern.get("subject", "")
    if not (stage and category and subject):
        return None
    try:
        first_at = datetime.fromisoformat(_attr(pattern, "firstAt").replace("Z", "+00:00"))
        last_at = datetime.fromisoformat(_attr(pattern, "lastAt").replace("Z", "+00:00"))
        at = datetime.fromisoformat(root.get("at", "").replace("Z", "+00:00"))
    except ValueError:
        return None
    evidence = [node.text.strip() for node in root.findall("evidence/sessionRef") if node.text]
    return RsiRequest(
        id=root.get("id", ""),
        agent=root.get("agent", ""),
        at=at,
        pattern=PatternStatistics(
            signature=Signature(stage=stage, category=category, subject=subject),
            count=_int(pattern, "count"),
            first_at=first_at,
            last_at=last_at,
            baseline_count=_int(pattern, "baselineCount"),
            samples=_int(pattern, "samples"),
        ),
        hypothesis=_text(root, "hypothesis") or None,
        suggestion=_text(root, "suggestion") or None,
        evidence=evidence,
    )


def _escape(value: str) -> str:
    return (value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
            .replace('"', "&quot;"))


def render_decision(request_id: str, verdict: str, reason: str, decided_at: str) -> str:
    """Render the primary's answer for the return leg."""
    return (
        f'<rsi-decision schema="1" request-id="{_escape(request_id)}" '
        f'verdict="{_escape(verdict)}" at="{_escape(decided_at)}">'
        f"<reason>{_escape(reason)}</reason>"
        "</rsi-decision>"
    )


def extract_request_parts(parts: list[str]) -> list[RsiRequest]:
    """Pick the RSI requests out of a list of A2A message parts."""
    found: list[RsiRequest] = []
    for part in parts:
        if REQUEST_TAG not in part:
            continue
        request = parse_request(part)
        if request is not None:
            found.append(request)
    return found
