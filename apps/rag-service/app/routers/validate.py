from typing import Dict
from fastapi import APIRouter
from pydantic import BaseModel, Field
from app.pipelines.prebuild_check import validate_repository

router = APIRouter(prefix="/rag", tags=["validate"])


class ValidateRepoRequest(BaseModel):
    repo_full_name: str
    branch: str = "main"
    files: Dict[str, str] = Field(default_factory=dict)


@router.post("/validate-repo")
def validate_endpoint(payload: ValidateRepoRequest):
    return validate_repository(
        repo_full_name=payload.repo_full_name,
        branch=payload.branch,
        files=payload.files,
    )
