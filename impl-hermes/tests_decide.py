"""Decision tests: recording, refusal, and the acceptance handoff."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path
from unittest import mock

from . import store
from .tests import sample_request
from .tools import decide


class DecideTests(unittest.TestCase):
    def setUp(self) -> None:
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(lambda: __import__("shutil").rmtree(self.dir, ignore_errors=True))
        self.config = {"rsi.workdir": str(self.dir), "rsi.improve_agent": "exec-bc01"}

    def test_unknown_verdict_is_refused(self) -> None:
        with self.assertRaises(ValueError):
            decide("r1", "maybe", "unsure", self.config)

    def test_rejection_records_and_does_not_dispatch(self) -> None:
        store.remember_pending("exec-a", sample_request("r1"), self.dir)
        with mock.patch("rsi.tools.dispatch") as dispatched:
            result = decide("r1", "rejected", "not a harness defect", self.config)
        dispatched.assert_not_called()
        self.assertEqual(result["verdict"], "rejected")
        self.assertIn("not re-filed", result["next"])

    def test_acceptance_dispatches_the_pattern(self) -> None:
        store.remember_pending("exec-a", sample_request("r1"), self.dir)
        sent = {"dispatched_to": "exec-bc01", "state": "submitted", "task_id": "t1", "reply": ""}
        with mock.patch("rsi.tools.dispatch", return_value=sent) as dispatched:
            result = decide("r1", "accepted", "genuine defect", self.config)
        self.assertEqual(result["dispatch"]["state"], "submitted")
        kwargs = dispatched.call_args.kwargs
        self.assertEqual(kwargs["pattern"]["subject"], "skill:docs-capture")
        self.assertEqual(kwargs["agent"], "exec-a")

    def test_acceptance_without_a_queued_report_says_so(self) -> None:
        with mock.patch("rsi.tools.dispatch") as dispatched:
            result = decide("missing", "accepted", "ok", self.config)
        dispatched.assert_not_called()
        self.assertIn("no longer queued", result["next"])
