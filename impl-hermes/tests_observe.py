"""Observation tests: status mapping, segment writing, and fail-open behaviour."""

from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from . import hooks, observe
from .model import Signature


class CategoryTests(unittest.TestCase):
    def test_status_vocabulary_maps_to_contract_categories(self) -> None:
        self.assertEqual(observe.categorise("cancelled"), "timeout")
        self.assertEqual(observe.categorise("permission"), "permission")
        self.assertEqual(observe.categorise("enoent"), "not-found")

    def test_message_hints_sharpen_a_generic_error(self) -> None:
        self.assertEqual(observe.categorise("error", "assertion failed"), "assertion")
        self.assertEqual(observe.categorise("failed", "protocol invalid"), "protocol")

    def test_unknown_failure_is_other(self) -> None:
        self.assertEqual(observe.categorise("failed", "something odd"), "other")

    def test_success_is_not_a_failure(self) -> None:
        self.assertFalse(observe.is_failure("ok"))
        self.assertFalse(observe.is_failure("success"))


class ObservationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(lambda: __import__("shutil").rmtree(self.dir, ignore_errors=True))

    def test_a_failed_tool_call_is_recorded(self) -> None:
        path = observe.observe_tool_call("bash", "cancelled", workdir=self.dir, agent="hermes")
        self.assertIsNotNone(path)
        text = path.read_text()
        self.assertIn("<category>timeout</category>", text)
        self.assertIn("<subject>tool:bash</subject>", text)

    def test_a_successful_call_is_not_recorded(self) -> None:
        self.assertIsNone(observe.observe_tool_call("bash", "ok", workdir=self.dir, agent="hermes"))

    def test_an_unfinished_session_is_recorded(self) -> None:
        path = observe.observe_session_end(
            completed=False, interrupted=True, reason="keyboard_interrupt",
            workdir=self.dir, agent="hermes")
        self.assertIsNotNone(path)
        self.assertIn("<subject>session</subject>", path.read_text())

    def test_a_completed_session_is_not_recorded(self) -> None:
        self.assertIsNone(observe.observe_session_end(
            completed=True, interrupted=False, workdir=self.dir, agent="hermes"))

    def test_notes_are_flattened_to_one_bounded_line(self) -> None:
        path = observe.observe_tool_call("bash", "failed", message="line one\nline two",
                                         workdir=self.dir, agent="hermes")
        note = [line for line in path.read_text().splitlines() if "note" in line][0]
        self.assertNotIn("\n", note)
        self.assertIn("line one line two", note)


class HookTests(unittest.TestCase):
    def setUp(self) -> None:
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(lambda: __import__("shutil").rmtree(self.dir, ignore_errors=True))
        self._prev = os.environ.get("HERMES_RSI_WORKDIR")
        os.environ["HERMES_RSI_WORKDIR"] = str(self.dir)
        os.environ["HERMES_RSI_AGENT"] = "hermes"

    def tearDown(self) -> None:
        if self._prev is None:
            os.environ.pop("HERMES_RSI_WORKDIR", None)
        else:
            os.environ["HERMES_RSI_WORKDIR"] = self._prev
        os.environ.pop("HERMES_RSI_AGENT", None)

    def test_post_tool_call_writes_a_segment(self) -> None:
        hooks.on_post_tool_call(tool_name="bash", status="cancelled")
        segments = list((self.dir / "rsi" / "observations").glob("*.xml"))
        self.assertEqual(len(segments), 1)

    def test_post_tool_call_never_raises(self) -> None:
        with mock.patch.object(observe, "observe_tool_call", side_effect=RuntimeError("boom")):
            self.assertIsNone(hooks.on_post_tool_call(tool_name="bash", status="error"))

    def test_session_end_ignores_a_clean_finish(self) -> None:
        hooks.on_session_end(completed=True, interrupted=False)
        self.assertEqual(list((self.dir / "rsi").glob("observations/*.xml")), [])
