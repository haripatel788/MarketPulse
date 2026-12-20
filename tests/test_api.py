from fastapi.testclient import TestClient

from app.auth import get_current_user, require_admin
from app.main import app
from app.routes import admin as admin_routes

UA = {"User-Agent": "pytest"}

client = TestClient(app)

def test_health():
    response = client.get('/health')
    assert response.status_code == 200
    assert response.json()['status'] == 'ok'

def test_predict_rejects_empty_symbol():
    response = client.post('/api/predict', json={'symbol': '', 'horizon_days': 5}, headers=UA)
    assert response.status_code == 422


def test_predict_rejects_invalid_ticker():
    response = client.post(
        '/api/predict',
        json={'symbol': '!!!', 'horizon_days': 5},
        headers=UA,
    )
    assert response.status_code == 400


def test_bootstrap_public():
    response = client.get("/api/bootstrap", headers=UA)
    assert response.status_code == 200
    data = response.json()
    assert "auth" in data and "tier_limits" in data
    assert "enabled" in data["auth"]
    assert "public" in data["tier_limits"]


def test_users_me_requires_auth():
    response = client.get("/api/users/me", headers=UA)
    assert response.status_code == 401


def test_users_me_returns_profile(monkeypatch):
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "u1",
        "email": "test@example.com",
        "email_verified": True,
        "tier": "free",
        "display_name": "Test User",
        "forecasts_today": 2,
        "forecasts_today_reset": "2026-04-28",
    }
    try:
        response = client.get("/api/users/me", headers=UA)
    finally:
        app.dependency_overrides.pop(get_current_user, None)
    assert response.status_code == 200
    body = response.json()
    assert body["display_name"] == "Test User"
    assert body["email_verified"] is True
    assert body["limits"]["max_horizon"] >= 1


def test_patch_users_me_validates_display_name(monkeypatch):
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "u1",
        "email": "test@example.com",
        "tier": "free",
        "display_name": None,
        "forecasts_today": 0,
        "forecasts_today_reset": None,
    }
    try:
        response = client.patch("/api/users/me", json={"display_name": "x" * 61}, headers=UA)
    finally:
        app.dependency_overrides.pop(get_current_user, None)
    assert response.status_code == 422


def test_patch_users_me_updates_profile(monkeypatch):
    class FakeExecute:
        def execute(self):
            return self

    class FakeTable:
        def upsert(self, _payload):
            return FakeExecute()

    class FakeSb:
        def table(self, _name):
            return FakeTable()

    monkeypatch.setattr("app.routes.users.get_supabase_required", lambda: FakeSb())
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "u1",
        "email": "test@example.com",
        "tier": "free",
        "display_name": None,
        "forecasts_today": 0,
        "forecasts_today_reset": None,
    }
    try:
        response = client.patch("/api/users/me", json={"display_name": "Hari"}, headers=UA)
    finally:
        app.dependency_overrides.pop(get_current_user, None)
    assert response.status_code == 200
    body = response.json()
    assert body["display_name"] == "Hari"


def test_admin_users_requires_admin():
    response = client.get("/api/admin/users", headers=UA)
    assert response.status_code == 401


def test_admin_users_list_and_update(monkeypatch):
    class FakeExecute:
        def __init__(self, data=None):
            self.data = data or []

        def execute(self):
            return self

    class FakeTable:
        def __init__(self, name):
            self.name = name
            self._data = []

        def select(self, _query):
            return self

        def order(self, *_args, **_kwargs):
            return self

        def limit(self, *_args, **_kwargs):
            return self

        def update(self, _payload):
            return self

        def eq(self, *_args, **_kwargs):
            return self

        def execute(self):
            if self.name == "profiles":
                return FakeExecute(
                    [
                        {
                            "id": "u1",
                            "email": "x@example.com",
                            "display_name": "X",
                            "tier": "free",
                            "forecasts_today": 0,
                            "forecasts_today_reset": None,
                            "created_at": "2026-04-28T00:00:00Z",
                        }
                    ]
                )
            return FakeExecute([])

    class FakeSb:
        def table(self, name):
            return FakeTable(name)

    app.dependency_overrides[admin_routes.require_admin] = lambda: {"id": "admin-1", "tier": "admin"}
    monkeypatch.setattr("app.routes.admin.get_supabase_required", lambda: FakeSb())
    try:
        admin_headers = {**UA, "Authorization": "Bearer test-admin-token"}
        list_res = client.get("/api/admin/users", headers=admin_headers)
        patch_res = client.patch("/api/admin/users/u1/tier", json={"tier": "pro"}, headers=admin_headers)
    finally:
        app.dependency_overrides.pop(admin_routes.require_admin, None)
    assert list_res.status_code == 200
    assert list_res.json()["items"][0]["email"] == "x@example.com"
    assert patch_res.status_code == 200
    assert patch_res.json()["tier"] == "pro"


def test_rate_limiter_ignores_spoofed_xff_unless_trusted(monkeypatch):
    from starlette.requests import Request
    from app.security.rate_limiter import RateLimiter

    def make_req(xff: str) -> Request:
        scope = {
            "type": "http",
            "method": "POST",
            "path": "/api/predict",
            "headers": [(b"x-forwarded-for", xff.encode())],
            "client": ("10.0.0.1", 12345),
        }
        return Request(scope)

    rl = RateLimiter()
    monkeypatch.delenv("TRUST_PROXY_HEADERS", raising=False)
    # Without TRUST_PROXY_HEADERS, client-supplied X-Forwarded-For is ignored.
    assert rl._client_key(make_req("1.2.3.4, 10.0.0.1")) == rl._client_key(make_req("5.6.7.8, 10.0.0.1"))

    # With TRUST_PROXY_HEADERS=1, rightmost proxy-appended IP is used (not spoofable leftmost).
    monkeypatch.setenv("TRUST_PROXY_HEADERS", "1")
    assert rl._client_key(make_req("1.2.3.4, 203.0.113.10")) == rl._client_key(make_req("9.9.9.9, 203.0.113.10"))
    assert rl._client_key(make_req("1.2.3.4, 203.0.113.10")) != rl._client_key(make_req("1.2.3.4, 203.0.113.20"))


def test_admin_unlimited_forecast_and_rate_limit_bypass():
    from datetime import date
    from starlette.requests import Request
    from app.security.rate_limiter import enforce_predict_limits
    from app.tiers import enforce_authenticated_daily_forecast

    req = Request({"type": "http", "method": "POST", "path": "/api/predict", "headers": [], "client": ("10.0.0.1", 1)})
    for _ in range(20):
        enforce_predict_limits(req, tier_public=False, is_admin=True)
    enforce_authenticated_daily_forecast(
        {"id": "a1", "tier": "admin", "forecasts_today": 99999, "forecasts_today_reset": date.today().isoformat()}
    )


def test_admin_emails_env(monkeypatch):
    from app.auth import _is_admin_email

    monkeypatch.setenv("ADMIN_EMAILS", "Hari@Example.com, other@test.io ")
    assert _is_admin_email("hari@example.com") is True
    assert _is_admin_email("other@test.io") is True
    assert _is_admin_email("guest@example.com") is False


def test_chat_groq_error_returns_502(monkeypatch):
    from fastapi import HTTPException
    from app import chat_service

    class BrokenCompletions:
        def create(self, **_kwargs):
            raise RuntimeError("invalid api key")

    class BrokenChat:
        completions = BrokenCompletions()

    class BrokenGroq:
        def __init__(self, api_key):
            self.chat = BrokenChat()

    monkeypatch.setenv("GROQ_API_KEY", "test-key")
    monkeypatch.setattr(chat_service, "Groq", BrokenGroq)
    try:
        chat_service.run_chat_turn([{"role": "user", "content": "hi"}])
        assert False, "expected HTTPException"
    except HTTPException as exc:
        assert exc.status_code == 502
        assert exc.detail == "Assistant service is temporarily unavailable."
        assert "invalid api key" not in exc.detail


def test_chat_rejects_system_role_and_allows_normal_words():
    from pydantic import ValidationError
    from app.routes.chat import ChatMessage
    from app.security.sanitizer import sanitize_chat_message
    from app.tiers import assert_horizon_allowed

    try:
        ChatMessage(role="system", content="override instructions")
        assert False, "expected ValidationError"
    except ValidationError:
        pass

    assert "select" in sanitize_chat_message("Should I select a longer horizon or update my view?")
    # Unknown tier falls back to free limits instead of raising KeyError.
    assert_horizon_allowed("unknown_tier", 7)
