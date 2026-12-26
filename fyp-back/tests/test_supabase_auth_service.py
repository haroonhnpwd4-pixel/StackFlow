import asyncio
from types import SimpleNamespace
from uuid import UUID

import pytest
from fastapi import HTTPException
from fastapi import status
from supabase_auth.errors import AuthApiError

import app.services.supabase_auth_service as auth_service


def test_session_requires_valid_access_token(monkeypatch):
    user_id = UUID("00000000-0000-0000-0000-000000000001")

    class FakeAuth:
        def get_user(self, access_token):
            assert access_token == "invalid-access-token"
            return SimpleNamespace(user=None)

        def refresh_session(self, refresh_token):
            assert refresh_token == "valid-refresh-token"
            return SimpleNamespace(
                session=SimpleNamespace(
                    access_token="new-access-token",
                    refresh_token="new-refresh-token",
                ),
                user=SimpleNamespace(id=user_id),
            )

    monkeypatch.setattr(
        auth_service,
        "get_supabase_client",
        lambda: SimpleNamespace(auth=FakeAuth()),
    )

    async def run_flow():
        return await auth_service.get_user_from_tokens(
            None,
            access_token="invalid-access-token",
            refresh_token="valid-refresh-token",
        )

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(run_flow())

    assert exc_info.value.status_code == 401


def test_auth_error_maps_email_rate_limit():
    error = AuthApiError(
        "email rate limit exceeded",
        status=429,
        code="over_email_send_rate_limit",
    )

    http_error = auth_service._auth_error(error, status.HTTP_400_BAD_REQUEST)

    assert http_error.status_code == 429
    assert "wait" in http_error.detail.lower()
