import json
from typing import Any, Dict
from app.core.db import get_conn, is_db_configured
from app.core.embeddings import embed_text
from app.core.llm import generate_structured_json
from app.pipelines.log_pruner import prune_logs
from app.pipelines.retriever import hybrid_retrieve

SYSTEM_PROMPT = """You are CampusDeploy AI's Build & Runtime Error Debugger.
Given pruned deployment error logs and retrieved troubleshooting documentation, diagnose the failure concisely for a college student.
Return ONLY valid JSON with these exact keys:
{
  "root_cause": "One-sentence summary of why the build or app crashed",
  "explanation": "Clear 2-3 sentence explanation tailored to beginners",
  "suggested_fix": "Copyable command or code snippet to fix the issue",
  "docs_reference": "Title/section of the retrieved doc or official framework guide",
  "confidence": 0.0
}
Do not invent platform limits that contradict the retrieved context."""


def diagnose_build(framework: str, raw_logs: str, stage: str = "build") -> Dict[str, Any]:
    pruned = prune_logs(raw_logs)
    pruned_text = str(pruned["pruned_text"])
    error_sig = str(pruned["error_signature"])

    retrieved = hybrid_retrieve(
        query_text=f"{framework} {stage} error\n{pruned_text[:1200]}",
        framework=framework,
        match_count=5,
    )

    context_blocks = []
    for i, doc in enumerate(retrieved, 1):
        context_blocks.append(
            f"[{i}] ({doc['source_type']} | {doc['framework']}) {doc['title']}\n{doc['content']}"
        )
    context_text = "\n\n".join(context_blocks) or "No knowledge base entries retrieved."

    user_prompt = (
        f"Framework: {framework}\n"
        f"Stage: {stage}\n\n"
        f"=== PRUNED ERROR LOG ===\n{pruned_text}\n\n"
        f"=== RETRIEVED TROUBLESHOOTING CONTEXT ===\n{context_text}"
    )

    top_doc = retrieved[0] if retrieved else None
    fallback = {
        "root_cause": (
            f"Build failed during {stage}: "
            + (pruned["matched_error_lines"][0][:140] if pruned["matched_error_lines"] else "check logs below.")
        ),
        "explanation": (
            top_doc["content"][:320]
            if top_doc
            else "Configure GEMINI_API_KEY in apps/rag-service/.env for full AI diagnosis."
        ),
        "suggested_fix": "Review the highlighted error lines and verify build command, env vars, and dependencies.",
        "docs_reference": top_doc["title"] if top_doc else "CampusDeploy AI Knowledge Base",
        "confidence": 0.4 if top_doc else 0.2,
    }

    result = generate_structured_json(SYSTEM_PROMPT, user_prompt, fallback)
    result["error_signature"] = error_sig
    result["retrieved_sources"] = [
        {"title": d["title"], "framework": d["framework"], "source_type": d["source_type"]}
        for d in retrieved
    ]
    return result


def record_feedback(
    framework: str,
    error_signature: str,
    fix_json: Dict[str, Any],
    helpful: bool,
) -> Dict[str, Any]:
    if not is_db_configured():
        return {"ok": False, "reason": "DATABASE_URL not configured"}

    snippet = str(fix_json.get("root_cause", error_signature))[:500]
    embedding = embed_text(f"{framework} {snippet} {fix_json.get('explanation', '')}")

    with get_conn() as conn:
        with conn.cursor() as cur:
            if helpful:
                cur.execute(
                    """
                    INSERT INTO rag_historical_fixes (framework, error_signature, error_snippet, fix_json, upvotes, embedding)
                    VALUES (%s, %s, %s, %s::jsonb, 1, %s::vector)
                    ON CONFLICT (error_signature) DO UPDATE SET
                      upvotes = rag_historical_fixes.upvotes + 1,
                      updated_at = NOW()
                    """,
                    (framework, error_signature, snippet, json.dumps(fix_json), embedding),
                )
            else:
                cur.execute(
                    """
                    UPDATE rag_historical_fixes
                    SET downvotes = downvotes + 1, updated_at = NOW()
                    WHERE error_signature = %s
                    """,
                    (error_signature,),
                )
    return {"ok": True, "helpful": helpful, "error_signature": error_signature}
