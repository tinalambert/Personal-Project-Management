import asyncio
import os

import httpx
from fastapi import HTTPException


OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
OPENROUTER_MODEL = "openai/gpt-oss-120b"
# Limit for the whole call. Keep it below CHAT_TIMEOUT in frontend/src/lib/api.ts.
OPENROUTER_TIMEOUT = 45


async def request_openrouter(
    messages: list[dict[str, str]],
    response_format: dict | None = None,
) -> str:
    api_key = os.getenv("OPENROUTER_API_KEY")
    if not api_key:
        raise HTTPException(
            status_code=500,
            detail="OPENROUTER_API_KEY is not configured.",
        )

    try:
        async with (
            asyncio.timeout(OPENROUTER_TIMEOUT),
            httpx.AsyncClient(timeout=OPENROUTER_TIMEOUT) as client,
        ):
            request_payload = {"model": OPENROUTER_MODEL, "messages": messages}
            if response_format is not None:
                request_payload["response_format"] = response_format
                # Skip providers that would ignore the schema.
                request_payload["provider"] = {"require_parameters": True}
            response = await client.post(
                OPENROUTER_URL,
                headers={"Authorization": f"Bearer {api_key}"},
                json=request_payload,
            )
            response.raise_for_status()
    except (TimeoutError, httpx.TimeoutException) as error:
        raise HTTPException(
            status_code=504,
            detail="OpenRouter took too long to respond.",
        ) from error
    except httpx.HTTPStatusError as error:
        raise HTTPException(
            status_code=502,
            detail="OpenRouter returned an error.",
        ) from error
    except httpx.RequestError as error:
        raise HTTPException(
            status_code=502,
            detail="Unable to connect to OpenRouter.",
        ) from error

    try:
        content = response.json()["choices"][0]["message"]["content"]
    except (ValueError, KeyError, IndexError, TypeError) as error:
        raise HTTPException(
            status_code=502,
            detail="OpenRouter returned an invalid response.",
        ) from error

    if not isinstance(content, str) or not content.strip():
        raise HTTPException(
            status_code=502,
            detail="OpenRouter returned an empty response.",
        )
    return content.strip()
