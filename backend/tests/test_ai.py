import asyncio

import httpx
import pytest
from fastapi import HTTPException

from backend.app import ai


def call_openrouter(monkeypatch, handler) -> str:
    client_class = httpx.AsyncClient
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(
        ai.httpx,
        "AsyncClient",
        lambda **options: client_class(
            transport=httpx.MockTransport(handler), **options
        ),
    )
    return asyncio.run(ai.request_openrouter([{"role": "user", "content": "Hi"}]))


def test_returns_message_content(monkeypatch):
    def handler(request):
        assert request.headers["Authorization"] == "Bearer test-key"
        return httpx.Response(
            200, json={"choices": [{"message": {"content": " Hello "}}]}
        )

    assert call_openrouter(monkeypatch, handler) == "Hello"


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(429),
        httpx.Response(200, text="not json"),
        httpx.Response(200, json={"choices": []}),
        httpx.Response(200, json={"choices": [{"message": {"content": None}}]}),
    ],
)
def test_bad_provider_responses_return_bad_gateway(monkeypatch, response):
    with pytest.raises(HTTPException) as error:
        call_openrouter(monkeypatch, lambda request: response)

    assert error.value.status_code == 502


def test_connection_failure_returns_bad_gateway(monkeypatch):
    def handler(request):
        raise httpx.ConnectError("offline")

    with pytest.raises(HTTPException) as error:
        call_openrouter(monkeypatch, handler)

    assert error.value.status_code == 502


def test_slow_provider_returns_gateway_timeout(monkeypatch):
    async def handler(request):
        await asyncio.sleep(5)

    monkeypatch.setattr(ai, "OPENROUTER_TIMEOUT", 0.05)
    with pytest.raises(HTTPException) as error:
        call_openrouter(monkeypatch, handler)

    assert error.value.status_code == 504
