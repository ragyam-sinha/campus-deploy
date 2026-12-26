from typing import List
from fastapi import APIRouter, Query
from pydantic import BaseModel, Field
from app.pipelines.showcase_index import index_project, semantic_search

router = APIRouter(prefix="/rag", tags=["showcase"])


class IndexProjectRequest(BaseModel):
    project_id: str
    title: str
    owner_username: str
    description: str = ""
    readme: str = ""
    tech_stack: List[str] = Field(default_factory=list)
    live_url: str = ""


class SearchRequest(BaseModel):
    query: str
    limit: int = 12


@router.post("/index-project")
def index_endpoint(payload: IndexProjectRequest):
    return index_project(
        project_id=payload.project_id,
        title=payload.title,
        owner_username=payload.owner_username,
        description=payload.description,
        readme=payload.readme,
        tech_stack=payload.tech_stack,
        live_url=payload.live_url,
    )


@router.post("/search")
def search_post(payload: SearchRequest):
    return semantic_search(query=payload.query, limit=payload.limit)


@router.get("/search")
def search_get(q: str = Query(..., min_length=1), limit: int = Query(12, ge=1, le=50)):
    return semantic_search(query=q, limit=limit)
