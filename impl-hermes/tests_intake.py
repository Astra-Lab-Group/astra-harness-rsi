"""Tests for the A2A ingress intake: what is filed and what is passed through."""

from __future__ import annotations

import tempfile
import unittest
from dataclasses import dataclass
from pathlib import Path

from . import store
from .intake import on_pre_gateway_dispatch
from .tests import sample_request


@dataclass
class FakePlatform:
    value: str


@dataclass
class FakeSource:
    platform: FakePlatform


@dataclass
class FakeEvent:
    text: str
    source: FakeSource


def a2a_event(text: str) -> FakeEvent:
    """An inbound message as the A2A adapter would produce it."""
    return FakeEvent(text=text, source=FakeSource(platform=FakePlatform("a2a")))


class IntakeTests(unittest.TestCase):
    def setUp(self) -> None:
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(lambda: __import__("shutil").rmtree(self.dir, ignore_errors=True))
        self._env = __import__("os").environ.get("HERMES_RSI_WORKDIR")
        __import__("os").environ["HERMES_RSI_WORKDIR"] = str(self.dir)

    def tearDown(self) -> None:
        env = __import__("os").environ
        if self._env is None:
            env.pop("HERMES_RSI_WORKDIR", None)
        else:
            env["HERMES_RSI_WORKDIR"] = self._env

    def test_files_a_valid_report_and_skips_dispatch(self) -> None:
        result = on_pre_gateway_dispatch(event=a2a_event(sample_request("r1")))
        self.assertEqual(result["action"], "skip")
        self.assertEqual(len(store.read_pending(self.dir)), 1)

    def test_passes_through_ordinary_a2a_traffic(self) -> None:
        self.assertIsNone(on_pre_gateway_dispatch(event=a2a_event("hello, are you free?")))
        self.assertEqual(store.read_pending(self.dir), [])

    def test_passes_through_a_report_from_a_non_a2a_platform(self) -> None:
        event = FakeEvent(text=sample_request(), source=FakeSource(platform=FakePlatform("telegram")))
        self.assertIsNone(on_pre_gateway_dispatch(event=event))
        self.assertEqual(store.read_pending(self.dir), [])

    def test_passes_through_a_malformed_report(self) -> None:
        self.assertIsNone(on_pre_gateway_dispatch(event=a2a_event("<rsi-request>broken")))
        self.assertEqual(store.read_pending(self.dir), [])

    def test_never_raises_without_an_event(self) -> None:
        self.assertIsNone(on_pre_gateway_dispatch())
