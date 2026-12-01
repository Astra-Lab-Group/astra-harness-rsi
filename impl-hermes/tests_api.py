"""Backend namespace tests: what the desktop surface is allowed to ask for."""

from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path

from . import config, plugin_api, store
from .tests import sample_request


class PluginApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(lambda: __import__("shutil").rmtree(self.dir, ignore_errors=True))
        self._prev = os.environ.get("HERMES_RSI_WORKDIR")
        os.environ["HERMES_RSI_WORKDIR"] = str(self.dir)
        config.reload()

    def tearDown(self) -> None:
        if self._prev is None:
            os.environ.pop("HERMES_RSI_WORKDIR", None)
        else:
            os.environ["HERMES_RSI_WORKDIR"] = self._prev
        config.reload()

    def test_state_reports_pending_and_frozen(self) -> None:
        store.remember_pending("exec-a", sample_request("r1"), self.dir)
        state = plugin_api.state()
        self.assertEqual(state["pending"], 1)
        self.assertFalse(state["frozen"])

    def test_reports_match_the_review_tool(self) -> None:
        store.remember_pending("exec-a", sample_request("r1"), self.dir)
        rows = plugin_api.reports()
        self.assertEqual(len(rows), 1)
        self.assertTrue(rows[0]["actionable"])

    def test_a_decision_requires_a_reason(self) -> None:
        with self.assertRaises(ValueError):
            plugin_api.decide({"request_id": "r1", "verdict": "rejected", "reason": " "})

    def test_a_decision_requires_an_id(self) -> None:
        with self.assertRaises(ValueError):
            plugin_api.decide({"verdict": "rejected", "reason": "why"})

    def test_a_decision_is_recorded(self) -> None:
        result = plugin_api.decide({"request_id": "r1", "verdict": "deferred", "reason": "need more"})
        self.assertEqual(result["verdict"], "deferred")
        self.assertTrue(store.decisions_path(self.dir).is_file())
