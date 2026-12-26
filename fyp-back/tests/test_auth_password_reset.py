import asyncio

import pytest
from fastapi import HTTPException

import app.services.auth_service as auth_service
from app.schemas.auth import UserRegisterRequest


def test_request_password_reset_is_unavailable_without_email():
    result = asyncio.run(
        auth_service.request_password_reset(None, "user@example.com")
    )

    assert "email" in result["message"].lower()
    assert "unavailable" in result["message"].lower()


def test_register_creates_verified_user_without_confirmation(monkeypatch):
    user = {
        "id": "00000000-0000-0000-0000-000000000001",
        "name": "Ada",
        "email": "ada@example.com",
        "is_verified": True,
    }

    async def fake_get_user_by_email(session, email):
        return None

    async def fake_get_user_by_name(session, name):
        return None

    async def fake_create_user(session, **kwargs):
        assert kwargs["is_verified"] is True
        return user

    monkeypatch.setattr(auth_service, "get_user_by_email", fake_get_user_by_email)
    monkeypatch.setattr(auth_service, "get_user_by_name", fake_get_user_by_name)
    monkeypatch.setattr(auth_service, "create_user", fake_create_user)
    monkeypatch.setattr(auth_service, "hash_password", lambda password: "hashed")
    monkeypatch.setattr(auth_service, "create_access_token", lambda user_id: "access")
    monkeypatch.setattr(auth_service, "create_refresh_token", lambda user_id: "refresh")

    payload = UserRegisterRequest(
        name="Ada",
        email="ada@example.com",
        password="securepass123",
    )
    result = asyncio.run(auth_service.register_user(None, payload))

    assert result.confirmation_required is False
    assert result.access_token == "access"
    assert result.refresh_token == "refresh"


def test_login_accepts_username(monkeypatch):
    user = {
        "id": "00000000-0000-0000-0000-000000000001",
        "name": "Ada",
        "email": "ada@example.com",
        "is_verified": True,
        "password_hash": "hashed",
    }

    async def fake_get_user_by_name(session, name):
        assert name == "Ada"
        return user

    monkeypatch.setattr(auth_service, "get_user_by_name", fake_get_user_by_name)
    monkeypatch.setattr(auth_service, "verify_password", lambda password, hash: True)
    monkeypatch.setattr(auth_service, "create_access_token", lambda user_id: "access")
    monkeypatch.setattr(auth_service, "create_refresh_token", lambda user_id: "refresh")

    payload = auth_service.UserLoginRequest(
        email="Ada",
        password="securepass123",
    )
    result = asyncio.run(auth_service.login_user(None, payload))

    assert result.user.name == "Ada"
    assert result.user.is_verified is True


def test_register_rejects_duplicate_username(monkeypatch):
    async def fake_get_user_by_email(session, email):
        return None

    async def fake_get_user_by_name(session, name):
        return {"id": "existing-user", "name": name}

    monkeypatch.setattr(auth_service, "get_user_by_email", fake_get_user_by_email)
    monkeypatch.setattr(auth_service, "get_user_by_name", fake_get_user_by_name)

    payload = UserRegisterRequest(
        name="Ada",
        email="ada@example.com",
        password="securepass123",
    )

    with pytest.raises(HTTPException) as caught:
        asyncio.run(auth_service.register_user(None, payload))

    assert caught.value.status_code == 409


def test_login_allows_user_without_email_verification(monkeypatch):
    user = {
        "id": "00000000-0000-0000-0000-000000000001",
        "name": "Ada",
        "email": "ada@example.com",
        "is_verified": False,
        "password_hash": "hashed",
    }

    async def fake_get_user_by_email(session, email):
        return user

    monkeypatch.setattr(auth_service, "get_user_by_email", fake_get_user_by_email)
    monkeypatch.setattr(auth_service, "verify_password", lambda password, hash: True)
    monkeypatch.setattr(auth_service, "create_access_token", lambda user_id: "access")
    monkeypatch.setattr(auth_service, "create_refresh_token", lambda user_id: "refresh")

    payload = auth_service.UserLoginRequest(
        email="ada@example.com",
        password="securepass123",
    )
    result = asyncio.run(auth_service.login_user(None, payload))

    assert result.access_token == "access"
    assert result.refresh_token == "refresh"
