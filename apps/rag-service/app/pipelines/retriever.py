from typing import Any, Dict, List, Optional
from app.core.db import get_conn, is_db_configured
from app.core.embeddings import embed_text


def hybrid_retrieve(
    query_text: str,
    framework: Optional[str] = None,
    match_count: int = 5,
) -> List[Dict[str, Any]]:
    """Runs hybrid search (pgvector cosine + Postgres FTS via RRF) using hybrid_search_rag RPC."""
    if not is_db_configured():
        return []

    norm_fw = (framework or "").lower().strip() or None
    if norm_fw in ("unknown", "other", "static", "backend"):
        norm_fw = None

    query_vec = embed_text(query_text, task_type="RETRIEVAL_QUERY")

    try:
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT source_type, doc_id, framework, title, content, score
                    FROM hybrid_search_rag(%s, %s::vector, %s, %s)
                    """,
                    (query_text[:1000], query_vec, norm_fw, match_count),
                )
                rows = cur.fetchall()
                return [
                    {
                        "source_type": r[0],
                        "doc_id": str(r[1]),
                        "framework": r[2],
                        "title": r[3],
                        "content": r[4],
                        "score": float(r[5] or 0.0),
                    }
                    for r in rows
                ]
    except Exception as exc:
        print(f"[retriever] hybrid search failed: {exc}")
        return []
