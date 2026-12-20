import json
import logging
import os
from typing import Any

from fastapi import HTTPException
from groq import Groq

from app.forecast_tool import run_forecast_via_tool
from app.security.sanitizer import sanitize_ticker
from app.tiers import assert_horizon_allowed, enforce_authenticated_daily_forecast, record_forecast_usage

logger = logging.getLogger(__name__)

MAX_TOOL_ROUNDS = 4
MAX_TOTAL_TOOL_CALLS = 3

SYSTEM_PROMPT = """You are MarketPulse, a candid financial assistant backed by a volatility-forecast API.
You must:
- Use the run_forecast tool when the user asks about future prices, outlook, risk, or a ticker.
- The tool does not predict direction. predicted_prices is just the last close; never present it as a target.
- Explain predicted_price_low/high as an 80% range and the _95 fields as a 95% range, calibrated on
  past data. expected_move_pct is a one-standard-deviation move to each date.
- If asked whether a stock will go up or down, say the model has no directional edge.
- Never claim guaranteed returns. If asked for advice you cannot support with data, say so plainly.
- Keep answers concise unless the user asks for detail.
"""


TOOLS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "run_forecast",
            "description": "Forecast expected volatility and calibrated 80%/95% price ranges for a US ticker or index symbol.",
            "parameters": {
                "type": "object",
                "properties": {
                    "symbol": {"type": "string", "description": "Ticker e.g. AAPL, MSFT, or ^GSPC"},
                    "horizon_days": {
                        "type": "integer",
                        "description": "Trading days ahead (respects user tier limit on backend)",
                        "default": 7,
                    },
                },
                "required": ["symbol"],
            },
        },
    }
]


FALLBACK_CHAT_MODELS = [
    "llama-3.1-8b-instant",
    "openai/gpt-oss-120b",
    "qwen/qwen3-32b",
]


def _create_completion(client: Groq, primary_model: str, conv: list[dict[str, Any]]):
    candidates = [primary_model] + [m for m in FALLBACK_CHAT_MODELS if m != primary_model]
    for idx, candidate in enumerate(candidates):
        try:
            return client.chat.completions.create(
                model=candidate,
                messages=conv,
                tools=TOOLS,
                tool_choice="auto",
                temperature=0.25,
                max_tokens=1200,
            )
        except Exception as exc:
            err_text = str(exc)
            is_model_err = "model_not_found" in err_text or "does not exist" in err_text
            if is_model_err and idx + 1 < len(candidates):
                logger.warning("Groq model %s unavailable, trying fallback", candidate)
                continue
            logger.exception("Groq chat completion failed")
            raise HTTPException(status_code=502, detail="Assistant service is temporarily unavailable.") from exc
    raise HTTPException(status_code=502, detail="Assistant service is temporarily unavailable.")


def run_chat_turn(
    messages: list[dict[str, Any]],
    *,
    user: dict | None = None,
    tier: str = "public",
    max_horizon: int = 7,
) -> str:
    api_key = os.getenv("GROQ_API_KEY")
    if not api_key:
        return "Chat is unavailable: set GROQ_API_KEY on the server."

    client = Groq(api_key=api_key)
    model = os.getenv("GROQ_CHAT_MODEL", os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile"))
    conv: list[dict[str, Any]] = [{"role": "system", "content": SYSTEM_PROMPT}] + list(messages)
    tool_calls_used = 0

    for _ in range(MAX_TOOL_ROUNDS):
        resp = _create_completion(client, model, conv)
        choice = resp.choices[0]
        msg = choice.message
        if getattr(msg, "tool_calls", None):
            assistant_tool_msg = {
                "role": "assistant",
                "content": msg.content or "",
                "tool_calls": [
                    {
                        "id": tc.id,
                        "type": "function",
                        "function": {"name": tc.function.name, "arguments": tc.function.arguments},
                    }
                    for tc in msg.tool_calls
                ],
            }
            conv.append(assistant_tool_msg)
            for tc in msg.tool_calls:
                if tc.function.name != "run_forecast":
                    conv.append(
                        {
                            "role": "tool",
                            "tool_call_id": tc.id,
                            "content": json.dumps({"error": "unknown tool"}),
                        }
                    )
                    continue
                if tool_calls_used >= MAX_TOOL_ROUNDS or tool_calls_used >= MAX_TOTAL_TOOL_CALLS:
                    conv.append(
                        {
                            "role": "tool",
                            "tool_call_id": tc.id,
                            "content": json.dumps({"error": "tool call limit reached for this turn"}),
                        }
                    )
                    continue
                tool_calls_used += 1
                try:
                    args = json.loads(tc.function.arguments or "{}")
                    sym = sanitize_ticker(str(args.get("symbol", "")).strip())
                    raw_hz = int(args.get("horizon_days", min(7, max_horizon)))
                    hz = max(1, min(raw_hz, max_horizon))
                    assert_horizon_allowed(tier, hz)
                    if user:
                        enforce_authenticated_daily_forecast(user)
                    out = run_forecast_via_tool(sym, hz)
                    if user:
                        try:
                            record_forecast_usage(user)
                        except HTTPException:
                            conv.append(
                                {
                                    "role": "tool",
                                    "tool_call_id": tc.id,
                                    "content": json.dumps({"error": "daily forecast limit reached"}),
                                }
                            )
                            continue
                        except Exception:
                            logger.exception("failed to record tool forecast usage")
                    conv.append(
                        {
                            "role": "tool",
                            "tool_call_id": tc.id,
                            "content": json.dumps(out.model_dump()),
                        }
                    )
                except HTTPException as exc:
                    conv.append(
                        {
                            "role": "tool",
                            "tool_call_id": tc.id,
                            "content": json.dumps({"error": str(exc.detail)}),
                        }
                    )
                except Exception:
                    logger.exception("tool run_forecast failed")
                    conv.append(
                        {
                            "role": "tool",
                            "tool_call_id": tc.id,
                            "content": json.dumps({"error": "Unable to run forecast for this ticker right now."}),
                        }
                    )
            continue

        return (msg.content or "").strip() or "I could not generate a response."

    return "Stopped after too many tool rounds; try a simpler question."
