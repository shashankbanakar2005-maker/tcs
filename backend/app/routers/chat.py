from fastapi import APIRouter, Depends, HTTPException, status
from pymongo.database import Database

from app.config import get_settings
from app.database import get_db
from app.models.schemas import ChatRequest, ChatResponse
from app.services.gemini_service import GeminiNotConfiguredError, ask_gemini_copilot

router = APIRouter(prefix="/api", tags=["Gemini AI Assistant"])


@router.get("/chat/status")
def get_chat_status():
    settings = get_settings()
    configured = bool(
        settings.gemini_api_key and settings.gemini_api_key != "your_gemini_api_key_here"
    )
    return {
        "configured": configured,
        "model": settings.gemini_model,
    }


@router.post("/chat", response_model=ChatResponse)
def chat_with_copilot(payload: ChatRequest, db: Database = Depends(get_db)) -> ChatResponse:
    try:
        result = ask_gemini_copilot(
            db=db,
            user_message=payload.message,
            machine_id=payload.machine_id,
            history=[turn.model_dump() for turn in payload.history],
            include_report_context=payload.include_report_context,
        )
        return ChatResponse(**result)
    except GeminiNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Gemini API request failed: {exc}",
        )
