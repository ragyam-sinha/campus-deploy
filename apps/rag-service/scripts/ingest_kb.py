"""Chunks & embeds Markdown guides from ../../knowledge-base into Supabase pgvector.

Usage:
    cd apps/rag-service
    python scripts/ingest_kb.py
"""

from pathlib import Path
import re
import sys

# Ensure app.* imports work when invoked directly
ROOT_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT_DIR))

from app.core.db import get_conn, is_db_configured
from app.core.embeddings import embed_text

KB_DIR = ROOT_DIR.parents[1] / "knowledge-base"

FRAMEWORK_MAP = {
    "vite-react": "vite",
    "node-express": "node",
    "python-fastapi": "python",
    "platform-limits": "platform",
}


def detect_framework(filename: str) -> str:
    for prefix, fw in FRAMEWORK_MAP.items():
        if prefix in filename:
            return fw
    return "platform"


def split_sections(markdown_text: str):
    """Splits markdown into (title, content) chunks by H2 headings."""
    parts = re.split(r"(?m)^##\s+", markdown_text)
    sections = []
    for part in parts[1:]:
        lines = part.splitlines()
        title = lines[0].strip()
        body = "\n".join(lines[1:]).strip()
        if title and body:
            sections.append((title, body))
    return sections


def main():
    if not is_db_configured():
        print("ERROR: DATABASE_URL is not configured in apps/rag-service/.env")
        sys.exit(1)

    md_files = sorted(KB_DIR.glob("*.md"))
    if not md_files:
        print(f"No markdown files found in {KB_DIR}")
        sys.exit(1)

    total = 0
    with get_conn() as conn:
        with conn.cursor() as cur:
            for path in md_files:
                framework = detect_framework(path.name)
                sections = split_sections(path.read_text(encoding="utf-8"))
                print(f"Ingesting {path.name} ({len(sections)} sections, framework={framework})...")
                for title, content in sections:
                    vec = embed_text(f"{framework}: {title}\n{content}", task_type="RETRIEVAL_DOCUMENT")
                    cur.execute(
                        """
                        INSERT INTO rag_knowledge_docs (framework, category, source_file, title, content, embedding)
                        VALUES (%s, %s, %s, %s, %s, %s::vector)
                        ON CONFLICT (source_file, title) DO UPDATE SET
                          content = EXCLUDED.content,
                          embedding = EXCLUDED.embedding
                        """,
                        (framework, "troubleshooting", path.name, title, content, vec),
                    )
                    total += 1

    print(f"Done! Upserted {total} knowledge-base chunks into pgvector.")


if __name__ == "__main__":
    main()
