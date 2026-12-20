import os
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from app.auth import get_optional_user
from app.chat_service import run_chat_turn
from app.security.audit import AuditEvent, audit_log
from app.security.rate_limiter import enforce_chat_limits
from app.security.sanitizer import sanitize_chat_message
from app.tiers import TIER_LIMITS, effective_tier

router = APIRouter(prefix="/chat", tags=["chat"])

MAX_TOTAL_CHARS = 16000


class ChatMessage(BaseModel):
    # Clients may only send user/assistant turns; system prompt is server-controlled.
    role: str = Field(pattern="^(user|assistant)$")
    content: str = Field(min_length=1, max_length=8000)


class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=40)


@router.post("")
def chat_endpoint(
    request: Request,
    body: ChatRequest,
    user: dict | None = Depends(get_optional_user),
) -> dict[str, str]:
    tier = effective_tier(user)
    enforce_chat_limits(request, is_admin=(tier == "admin"))
    if tier == "public" and os.getenv("CHAT_ALLOW_PUBLIC", "").lower() not in ("1", "true", "yes"):
        raise HTTPException(
            status_code=402,
            detail="Chat requires a signed-in user, or set CHAT_ALLOW_PUBLIC=1 for local demos.",
        )

    normalized: list[dict[str, Any]] = []
    total_chars = 0
    for m in body.messages:
        content = sanitize_chat_message(m.content) if m.role == "user" else (m.content or "").strip()[:4000]
        total_chars += len(content)
        if total_chars > MAX_TOTAL_CHARS:
            raise HTTPException(status_code=400, detail="Conversation is too long. Please shorten your messages.")
        normalized.append({"role": m.role, "content": content})

    audit_log(
        AuditEvent.CHAT_MESSAGE,
        request,
        user_id=(user or {}).get("id"),
        details={"tier": tier},
    )
    max_horizon = TIER_LIMITS.get(tier, TIER_LIMITS["free"])["max_horizon"]
    reply = run_chat_turn(normalized, user=user, tier=tier, max_horizon=max_horizon)
    return {"reply": reply}
