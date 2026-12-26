from contextlib import contextmanager
import psycopg
from pgvector.psycopg import register_vector
from app.core.config import settings


def is_db_configured() -> bool:
    return bool(settings.database_url)


@contextmanager
def get_conn():
    if not settings.database_url:
        raise RuntimeError("DATABASE_URL is not configured in apps/rag-service/.env")
    with psycopg.connect(settings.database_url, autocommit=True) as conn:
        register_vector(conn)
        yield conn
