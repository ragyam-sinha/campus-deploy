import json
from typing import Any, Dict
import httpx
from google import genai
from google.genai import types
from app.core.config import settings


def generate_structured_json(system_prompt: str, user_prompt: str, fallback: Dict[str, Any]) -> Dict[str, Any]:
    # 1. Primary: Gemini Developer API Free Tier with structured JSON output
    if settings.gemini_api_key:
        try:
            client = genai.Client(api_key=settings.gemini_api_key)
            resp = client.models.generate_content(
                model=settings.gemini_llm_model,
                contents=user_prompt,
                config=types.GenerateContentConfig(
                    system_instruction=system_prompt,
                    temperature=0.2,
                    response_mime_type="application/json",
                ),
            )
            if resp.text:
                return json.loads(resp.text)
        except Exception as exc:
            print(f"[llm] Gemini call failed, trying fallback: {exc}")

    # 2. Optional fallback: local Ollama
    if settings.ollama_base_url:
        try:
            with httpx.Client(timeout=30.0) as client:
                r = client.post(
                    f"{settings.ollama_base_url.rstrip('/')}/api/generate",
                    json={
                        "model": settings.ollama_model,
                        "prompt": f"{system_prompt}\n\n{user_prompt}\n\nRespond strictly with valid JSON.",
                        "format": "json",
                        "stream": False,
                    },
                )
                r.raise_for_status()
                return json.loads(r.json().get("response", "{}"))
        except Exception as exc:
            print(f"[llm] Ollama fallback failed: {exc}")

    return fallback
