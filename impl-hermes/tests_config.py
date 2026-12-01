"""Configuration tests: defaults, freezing, and the workdir resolution."""

from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from . import config, hooks, intake, store


class ConfigTests(unittest.TestCase):
    def setUp(self) -> None:
        config.reload()
        self.addCleanup(config.reload)

    def test_defaults_are_not_frozen(self) -> None:
        with mock.patch.object(config, "_read", return_value=dict(config.DEFAULTS)):
            self.assertFalse(config.frozen())

    def test_disabled_freezes_everything(self) -> None:
        values = dict(config.DEFAULTS, disabled=True)
        with mock.patch.object(config, "_read", return_value=values):
            self.assertTrue(config.frozen())
            self.assertIn("rsi.disabled", config.reason())

    def test_enabled_false_also_freezes(self) -> None:
        values = dict(config.DEFAULTS, enabled=False)
        with mock.patch.object(config, "_read", return_value=values):
            self.assertTrue(config.frozen())
            self.assertIn("rsi.enabled", config.reason())

    def test_workdir_falls_back_to_the_hermes_home(self) -> None:
        values = dict(config.DEFAULTS, workdir="")
        with mock.patch.object(config, "_read", return_value=values):
            with mock.patch.dict(os.environ, {"HERMES_HOME": "/tmp/hermes-home"}, clear=False):
                self.assertEqual(config.workdir(), Path("/tmp/hermes-home"))

    def test_agent_falls_back_to_the_profile(self) -> None:
        values = dict(config.DEFAULTS, agent="")
        with mock.patch.object(config, "_read", return_value=values):
            with mock.patch.dict(os.environ, {"HERMES_PROFILE": "primary-a"}, clear=False):
                self.assertEqual(config.agent(), "primary-a")


class FrozenBehaviourTests(unittest.TestCase):
    def setUp(self) -> None:
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(lambda: __import__("shutil").rmtree(self.dir, ignore_errors=True))
        config.reload()

    def _frozen(self):
        return mock.patch.object(config, "frozen", return_value=True)

    def test_a_frozen_capability_observes_nothing(self) -> None:
        with self._frozen(), mock.patch.dict(os.environ, {"HERMES_RSI_WORKDIR": str(self.dir)}):
            hooks.on_post_tool_call(tool_name="bash", status="cancelled")
        self.assertEqual(list((self.dir / "rsi").glob("observations/*.xml"))
                         if (self.dir / "rsi").exists() else [], [])

    def test_a_frozen_capability_files_nothing(self) -> None:
        from dataclasses import dataclass

        @dataclass
        class Platform:
            value: str

        @dataclass
        class Source:
            platform: Platform

        @dataclass
        class Event:
            text: str
            source: Source

        event = Event(text='<rsi-request schema="1" id="r"/>',
                      source=Source(platform=Platform("a2a")))
        with self._frozen():
            self.assertIsNone(intake.on_pre_gateway_dispatch(event=event))
        self.assertEqual(store.read_pending(self.dir), [])

    def test_a_frozen_capability_reviews_empty(self) -> None:
        from . import tools

        with self._frozen():
            self.assertEqual(tools.review({"rsi.workdir": str(self.dir)}), [])
