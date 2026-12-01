"""Reading this plugin's own configuration.

One place decides what the plugin's settings are, so a hook and a tool cannot
disagree about whether the capability is frozen. Reading is defensive: a broken
config file must not silently disable a plugin the operator believes is running,
nor take the session down.
"""

from __future__ import annotations

import logging
import os
from functools import lru_cache
from pathlib import Path

logger = logging.getLogger(__name__)

#: Defaults mirror `plugin.yaml`'s config_schema.
DEFAULTS: dict = {
    "enabled": True,
    "disabled": False,
    "workdir": "",
    "agent": "",
    "min_count": 5,
    "min_growth": 3.0,
    "cooldown_hours": 48,
    "improve_agent": "",
    "uplink_peer": "",
}


def _plugin_namespace() -> tuple[str, ...]:
    """Config namespace for this plugin, matching plugin.yaml's name."""
    return ("plugins", "rsi")


@lru_cache(maxsize=1)
def _read() -> dict:
    """Read `plugins.rsi.*` once per process.

    The values are cached because hooks run per tool call; a config change takes
    effect on the next session, which is the same contract the rest of the plugin
    surface has.
    """
    merged = dict(DEFAULTS)
    try:
        from hermes_cli.config import cfg_get, load_config_readonly

        all_config = load_config_readonly()
        user = cfg_get(all_config, *_plugin_namespace(), default={}) or {}
        if isinstance(user, dict):
            merged.update(user)
    except Exception as exc:
        logger.warning("rsi: configuration unreadable, using defaults: %s", exc)
    for key in ("workdir", "improve_agent", "uplink_peer"):
        value = merged.get(key)
        if isinstance(value, str) and value.strip():
            merged[key] = str(Path(value).expanduser())
    return merged


def reload() -> None:
    """Drop the cached configuration (tests and an explicit reload)."""
    _read.cache_clear()


def value(key: str, default=None):
    """One setting."""
    return _read().get(key, DEFAULTS.get(key, default))


def frozen() -> bool:
    """Whether every operation must be refused.

    `disabled` and `enabled: false` mean the same thing at runtime; they are
    separate keys so "this was never meant to run" and "stop it now" stay
    distinguishable in the configuration's history.
    """
    if bool(value("disabled")):
        return True
    return not bool(value("enabled"))


def reason() -> str:
    """Why the capability is frozen, for the refusal message."""
    if bool(value("disabled")):
        return "rsi is disabled (rsi.disabled)"
    return "rsi is not enabled (rsi.enabled = false)"


def workdir() -> Path:
    """Where this agent keeps its RSI state."""
    configured = str(value("workdir") or os.environ.get("HERMES_RSI_WORKDIR", "")).strip()
    if configured:
        return Path(configured).expanduser()
    home = os.environ.get("HERMES_HOME", "").strip()
    root = Path(home).expanduser() if home else Path.home() / ".hermes"
    return root


def agent() -> str:
    """Instance name recorded on observations and requests."""
    configured = str(value("agent") or os.environ.get("HERMES_RSI_AGENT", "")).strip()
    if configured:
        return configured
    return os.environ.get("HERMES_PROFILE", "").strip() or "hermes"
