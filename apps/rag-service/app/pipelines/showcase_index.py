from typing import Any, Dict, List
from app.core.db import get_conn, is_db_configured
from app.core.embeddings import embed_text


def _chunk_text(text: str, max_chars: int = 1200) -> List[str]:
    cleaned = (text or "").strip()
    if not cleaned:
        return []
    chunks = []
    start = 0
    while start < len(cleaned):
        end = min(len(cleaned), start + max_chars)
        chunks.append(cleaned[start:end].strip())
        start = end - 120 if end < len(cleaned) else end
    return chunks[:6]


def index_project(
    project_id: str,
    title: str,
    owner_username: str,
    description: str,
    readme: str,
    tech_stack: List[str],
    live_url: str,
) -> Dict[str, Any]:
    if not is_db_configured():
        return {"ok": False, "reason": "DATABASE_URL not configured"}

    summary = (
        f"Project: {title}\n"
        f"Author: @{owner_username}\n"
        f"Tech Stack: {', '.join(tech_stack)}\n"
        f"Description: {description}\n\n"
        f"{readme}"
    )
    chunks = _chunk_text(summary)
    if not chunks:
        chunks = [f"{title} by @{owner_username} ({', '.join(tech_stack)})"]

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM project_showcase_embeddings WHERE project_id = %s", (project_id,))
            for idx, chunk in enumerate(chunks):
                vec = embed_text(chunk, task_type="RETRIEVAL_DOCUMENT")
                cur.execute(
                    """
                    INSERT INTO project_showcase_embeddings
                    (project_id, chunk_index, title, owner_username, chunk_text, tech_stack, live_url, embedding)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s::vector)
                    """,
                    (project_id, idx, title, owner_username, chunk, tech_stack, live_url, vec),
                )

    return {"ok": True, "project_id": project_id, "chunks_indexed": len(chunks)}


def semantic_search(query: str, limit: int = 12) -> Dict[str, Any]:
    if not is_db_configured():
        return {"results": [], "rag_available": False}

    query_vec = embed_text(query, task_type="RETRIEVAL_QUERY")
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT DISTINCT ON (project_id)
                  project_id, title, owner_username, chunk_text, tech_stack, live_url,
                  1 - (embedding <=> %s::vector) AS similarity
                FROM project_showcase_embeddings
                ORDER BY project_id, embedding <=> %s::vector ASC
                """,
                (query_vec, query_vec),
            )
            rows = cur.fetchall()

    results = [
        {
            "project_id": str(r[0]),
            "title": r[1],
            "owner_username": r[2],
            "chunk_text": r[3],
            "tech_stack": list(r[4] or []),
            "live_url": r[5],
            "similarity": float(r[6] or 0.0),
        }
        for r in rows
    ]
    results.sort(key=lambda x: x["similarity"], reverse=True)
    return {"results": results[:limit], "rag_available": True}
