from contextlib import asynccontextmanager
import logging
from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pymongo.errors import PyMongoError

from app.config import get_settings
from app.database import close_db, init_db
from app.routers import alerts, chat, dashboard, machines, predictions, reports, upload
from app.services.ml_service import get_ml_service

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    get_ml_service()
    yield
    close_db()


def create_app() -> FastAPI:
    settings = get_settings()

    app = FastAPI(
        title="Predictive Maintenance Copilot API",
        description="FastAPI + MongoDB telemetry ingestion, threshold/statistical screening, and reporting backend.",
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(_: Request, exc: RequestValidationError):
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content={
                "error": "ValidationError",
                "detail": exc.errors(),
            },
        )

    @app.exception_handler(PyMongoError)
    async def pymongo_exception_handler(_: Request, exc: PyMongoError):
        logger.error("MongoDB operation failed: %s", exc)
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "error": "DatabaseUnavailable",
                "detail": "MongoDB is currently unavailable. Verify MONGODB_URI and ensure MongoDB is running.",
            },
        )

    @app.exception_handler(Exception)
    async def generic_exception_handler(_: Request, exc: Exception):
        logger.exception("Unhandled server exception: %s", exc)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "error": "InternalServerError",
                "detail": "An unexpected internal error occurred.",
            },
        )

    @app.get("/api/health", tags=["Health"])
    def health_check():
        return {"status": "ok", "service": "predictive-maintenance-copilot-api"}

    app.include_router(dashboard.router)
    app.include_router(machines.router)
    app.include_router(upload.router)
    app.include_router(predictions.router)
    app.include_router(alerts.router)
    app.include_router(reports.router)
    app.include_router(chat.router)

    return app


app = create_app()
