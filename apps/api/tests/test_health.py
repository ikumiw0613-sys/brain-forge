import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import Settings
from app.main import app, create_app


def test_health():
    with TestClient(app) as client:
        response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "brain-forge-api"}


@pytest.mark.parametrize("origin", ["http://localhost:5173", "http://127.0.0.1:5173"])
def test_vite_origin(origin):
    with TestClient(app) as client:
        response = client.get("/api/v1/health", headers={"Origin": origin})
    assert response.headers["access-control-allow-origin"] == origin


def test_unlisted_origin():
    with TestClient(app) as client:
        response = client.options(
            "/api/v1/health",
            headers={"Origin": "https://example.org", "Access-Control-Request-Method": "GET"},
        )
    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers


def test_custom_cors_origin_from_settings(monkeypatch):
    monkeypatch.setenv("CORS_ALLOW_ORIGINS", "https://brain-forge.vercel.app/, http://localhost:5173")
    custom_app = create_app()
    with TestClient(custom_app) as client:
        response = client.get("/api/v1/health", headers={"Origin": "https://brain-forge.vercel.app"})
    assert response.headers["access-control-allow-origin"] == "https://brain-forge.vercel.app"


@pytest.mark.parametrize("invalid_origin", ["*", "https://example.org/path", "ftp://example.org"])
def test_invalid_cors_origin_rejected(invalid_origin):
    with pytest.raises(ValidationError):
        Settings(_env_file=None, cors_allow_origins=invalid_origin)
