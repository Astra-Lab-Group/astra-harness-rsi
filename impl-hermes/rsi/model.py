"""The shapes the RSI contract defines, as Python dataclasses.

Mirrored from `astra-harness-rsi/spec`: a signature is three parts, a request
carries statistics and advice, a ledger entry records what changed and whether
it worked. Keeping the shapes here — rather than parsing ad hoc — is what lets
the two implementations stay compatible.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Literal

Stage = Literal["startup", "planning", "tool-call", "verification", "handoff", "other"]
Category = Literal["timeout", "permission", "not-found", "assertion", "protocol", "resource", "other"]
Verdict = Literal["adopted", "rejected", "reverted"]


@dataclass(frozen=True)
class Signature:
    """The three parts that group failures."""

    stage: str
    category: str
    subject: str

    @property
    def key(self) -> str:
        """Stable grouping key."""
        return f"{self.stage}\x00{self.category}\x00{self.subject}"


@dataclass(frozen=True)
class ScoreVector:
    """The four objectives an improvement is judged on."""

    passed: float
    tokens: int
    latency_ms: int
    violations: int


@dataclass
class PatternStatistics:
    """Aggregated evidence for one signature over a window."""

    signature: Signature
    count: int
    first_at: datetime
    last_at: datetime
    baseline_count: int = 0
    samples: int = 0


@dataclass
class RsiRequest:
    """What an instance sends upward when a pattern crosses the threshold."""

    id: str
    agent: str
    at: datetime
    pattern: PatternStatistics
    hypothesis: str | None = None
    suggestion: str | None = None
    evidence: list[str] = field(default_factory=list)


@dataclass
class Decision:
    """The primary's answer to a request."""

    request_id: str
    verdict: Literal["accepted", "deferred", "rejected"]
    reason: str
    decided_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))


@dataclass
class Policy:
    """Thresholds, mirroring `spec/policy.md`."""

    min_count: int = 5
    min_growth: float = 3.0
    cooldown_hours: int = 48
    window_hours: int = 168

    def window_start(self, now: datetime) -> datetime:
        """Start of the evaluation window."""
        return now - timedelta(hours=self.window_hours)
