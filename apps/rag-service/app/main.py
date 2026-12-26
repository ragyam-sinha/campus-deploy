from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.core.db import is_db_configured
from app.routers import debug, validate, showcase

app = FastAPI(
    title="CampusDeploy AI — RAG Service",
    version="0.1.0",
    description="Automated build debugger, pre-build validator, and semantic campus project search.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.allowed_origins.split(",") if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(debug.router)
app.include_router(validate.router)
app.include_router(showcase.router)


@app.get("/health")
def health():
    return {
        "service": "campus-deploy-rag",
        "status": "ok",
        "db_configured": is_db_configured(),
        "gemini_configured": bool(settings.gemini_api_key),
        "embedding_dim": settings.embedding_dim,
    }
