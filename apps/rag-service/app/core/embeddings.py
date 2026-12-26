import hashlib
import math
from typing import List
from google import genai
from google.genai import types
from app.core.config import settings


def _fallback_hash_embedding(text: str, dim: int = 768) -> List[float]:
    """Deterministic local fallback vector only when GEMINI_API_KEY is unset."""
    vec = [0.0] * dim
    tokens = text.lower().split()
    if not tokens:
        return vec
    for tok in tokens[:256]:
        digest = hashlib.sha256(tok.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:2], "big") % dim
        sign = 1.0 if digest[2] % 2 == 0 else -1.0
        vec[idx] += sign
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / norm for v in vec]


def embed_text(text: str, task_type: str = "RETRIEVAL_DOCUMENT") -> List[float]:
    clean = (text or "").strip()[:8000]
    if not clean:
        return [0.0] * settings.embedding_dim

    if settings.gemini_api_key:
        client = genai.Client(api_key=settings.gemini_api_key)
        response = client.models.embed_content(
            model=settings.gemini_embed_model,
            contents=clean,
            config=types.EmbedContentConfig(
                task_type=task_type,
                output_dimensionality=settings.embedding_dim,
            ),
        )
        return list(response.embeddings[0].values)

    return _fallback_hash_embedding(clean, settings.embedding_dim)
