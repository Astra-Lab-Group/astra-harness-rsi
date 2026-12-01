"""Tests for the primary's RSI plugin: parsing, inbox, decisions, triage."""

from __future__ import annotations

import os
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from . import store
from .model import Policy
from .protocol import extract_request_parts, parse_request, render_decision
from .tools import decide, review


def sample_request(request_id: str = "r1", count: int = 7, baseline: int = 1) -> str:
    """A request payload as an instance would render it."""
    now = datetime.now(timezone.utc)
    first = (now - timedelta(days=2)).isoformat().replace("+00:00", "Z")
    last = now.isoformat().replace("+00:00", "Z")
    return (
        f'<rsi-request schema="1" id="{request_id}" agent="exec-a" at="{last}">'
        f'<pattern stage="tool-call" category="timeout" subject="skill:docs-capture">'
        f"<count>{count}</count><firstAt>{first}</firstAt><lastAt>{last}</lastAt>"
        f"<baselineCount>{baseline}</baselineCount><samples>3</samples>"
        "</pattern>"
        "<hypothesis>readiness wait missing</hypothesis>"
        "<evidence><sessionRef>a8431e77</sessionRef></evidence>"
        "</rsi-request>"
    )


class ProtocolTests(unittest.TestCase):
    def test_parses_a_well_formed_request(self) -> None:
        request = parse_request(sample_request())
        assert request is not None
        self.assertEqual(request.pattern.count, 7)
        self.assertEqual(request.pattern.signature.subject, "skill:docs-capture")
        self.assertEqual(request.evidence, ["a8431e77"])
        self.assertEqual(request.hypothesis, "readiness wait missing")

    def test_ignores_non_rsi_parts(self) -> None:
        self.assertIsNone(parse_request("just a plain message"))
        self.assertIsNone(parse_request("<other/>"))
        self.assertEqual(extract_request_parts(["hi", sample_request()])[0].id, "r1")

    def test_rejects_malformed_xml(self) -> None:
        self.assertIsNone(parse_request("<rsi-request>"))

    def test_renders_a_decision(self) -> None:
        text = render_decision("r1", "accepted", "worth fixing", "2026-12-01T00:00:00+00:00")
        self.assertIn('verdict="accepted"', text)
        self.assertIn("worth fixing", text)


class StoreTests(unittest.TestCase):
    def setUp(self) -> None:
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(lambda: __import__("shutil").rmtree(self.dir, ignore_errors=True))

    def test_pending_survives_a_reread(self) -> None:
        store.remember_pending("exec-a", sample_request(), self.dir)
        entries = store.read_pending(self.dir)
        self.assertEqual(len(entries), 1)
        self.assertEqual(entries[0]["agent"], "exec-a")
        self.assertEqual(parse_request(entries[0]["payload"]).id, "r1")

    def test_decisions_append(self) -> None:
        from .model import Decision
        store.record_decision(Decision("r1", "accepted", "fix it"), self.dir)
        store.record_decision(Decision("r2", "rejected", "not ours"), self.dir)
        text = store.decisions_path(self.dir).read_text()
        self.assertEqual(text.count("(decision "), 2)

    def test_clear_keeps_the_file(self) -> None:
        store.remember_pending("exec-a", sample_request(), self.dir)
        store.clear_pending(self.dir)
        self.assertEqual(store.read_pending(self.dir), [])
        self.assertTrue(store.pending_path(self.dir).is_file())


class TriageTests(unittest.TestCase):
    def setUp(self) -> None:
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(lambda: __import__("shutil").rmtree(self.dir, ignore_errors=True))
        self.config = {"rsi.workdir": str(self.dir)}

    def test_reports_are_actionable_above_threshold(self) -> None:
        store.remember_pending("exec-a", sample_request(count=7, baseline=1), self.dir)
        reports = review(self.config)
        self.assertEqual(len(reports), 1)
        self.assertTrue(reports[0]["actionable"])

    def test_chronic_noise_is_not_actionable(self) -> None:
        store.remember_pending("exec-a", sample_request(count=7, baseline=7), self.dir)
        reports = review(self.config)
        self.assertFalse(reports[0]["actionable"])

    def test_decision_is_recorded_with_a_reason(self) -> None:
        result = decide("r1", "accepted", "genuine harness defect", self.config)
        self.assertEqual(result["verdict"], "accepted")
        self.assertIn("does not edit skills", result["next"])
        self.assertTrue(store.decisions_path(self.dir).is_file())

    def test_unknown_verdict_is_refused(self) -> None:
        with self.assertRaises(ValueError):
            decide("r1", "maybe", "unsure", self.config)
