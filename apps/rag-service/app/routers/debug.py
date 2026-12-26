from typing import Any, Dict
from fastapi import APIRouter
from pydantic import BaseModel
from app.pipelines.build_debugger import diagnose_build, record_feedback

router = APIRouter(prefix="/rag", tags=["debug"])


class DiagnoseRequest(BaseModel):
    deployment_id: str | None = None
    framework: str = "unknown"
    raw_logs: str
    stage: str = "build"


class FeedbackRequest(BaseModel):
    deployment_id: str | None = None
    framework: str = "unknown"
    error_signature: str
    fix_json: Dict[str, Any]
    helpful: bool


@router.post("/diagnose-build")
def diagnose_endpoint(payload: DiagnoseRequest):
    return diagnose_build(
        framework=payload.framework,
        raw_logs=payload.raw_logs,
        stage=payload.stage,
    )


@router.post("/feedback")
def feedback_endpoint(payload: FeedbackRequest):
    return record_feedback(
        framework=payload.framework,
        error_signature=payload.error_signature,
        fix_json=payload.fix_json,
        helpful=payload.helpful,
    )
