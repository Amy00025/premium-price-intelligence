"""Premium Price Intelligence — FastAPI application. Docs at /docs."""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import VERSION, router
from app.core.config import get_settings
from app.core.errors import register_error_handlers
from app.services.datasets import recover_interrupted_ingestion
from app.services.training import recover_interrupted_runs

logging.basicConfig(level=logging.INFO)


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Work runs in this process's thread pools, so anything mid-flight at startup was killed by a restart.
    runs, ds = recover_interrupted_runs(), recover_interrupted_ingestion()
    if runs or ds:
        logging.getLogger("ppi").warning("Marked %d training run(s) and %d dataset(s) as interrupted by restart", runs, ds)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        lifespan=lifespan,
        title="Premium Price Intelligence API",
        version=VERSION,
        description="Upload a dataset, train Decision Tree / Gradient Boosting / Neural Network regressors, compare them on a held-out split, and predict.",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,  # explicit origins only; never "*" in production
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Content-Type"],
    )
    register_error_handlers(app)
    app.include_router(router)
    return app


app = create_app()
