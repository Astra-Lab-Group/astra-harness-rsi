"""rsi — recursive self-improvement for a Hermes Agent.

Every operation lives here: observe this agent's tool calls, evaluate patterns,
send a request upward, receive and decide one, hand work to a harness instance,
record the verdict. Deployment configuration decides which ones this agent
exercises; nothing is compiled out by role.

Two boundaries hold the capability honest. It never edits a skill — improvement
happens on the harness side where it can be verified. And a broken hook never
affects the call it observed: observation is fail-open throughout.
"""

from __future__ import annotations

import logging

logger = logging.getLogger(__name__)


def register(ctx) -> None:
    """Wire the tools, every hook, and the desktop plugin's backend routes."""
    try:
        from . import hooks, intake, tools

        ctx.register_tool(
            name=tools.REVIEW_SCHEMA["name"], toolset="rsi",
            schema=tools.REVIEW_SCHEMA, handler=tools.handle_review,
            description=tools.REVIEW_SCHEMA["description"],
        )
        ctx.register_tool(
            name=tools.DECIDE_SCHEMA["name"], toolset="rsi",
            schema=tools.DECIDE_SCHEMA, handler=tools.handle_decide,
            description=tools.DECIDE_SCHEMA["description"],
        )
        ctx.register_hook("post_tool_call", hooks.on_post_tool_call)
        ctx.register_hook("on_session_end", hooks.on_session_end)
        ctx.register_hook("pre_gateway_dispatch", intake.on_pre_gateway_dispatch)
        ctx.register_hook("on_session_start", hooks.on_session_start)
    except Exception as exc:  # a broken plugin must not take the process down
        logger.error("rsi: registration failed: %s", exc)
        return

    # The desktop surface calls this namespace; if the host does not offer one,
    # the agent-side capability still works.
    try:
        from . import plugin_api

        register_api = getattr(ctx, "register_plugin_api", None)
        if register_api is not None:
            register_api(plugin_api.register)
            logger.info("rsi: desktop surface routes registered at /api/plugins/rsi")
    except Exception as exc:
        logger.warning("rsi: desktop surface unavailable: %s", exc)

    logger.info("rsi: registered 2 tools and 4 hooks (observe, intake, note)")
