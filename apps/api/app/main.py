from datetime import datetime, timezone

from fastapi import FastAPI

APP_NAME = "karno-api"

app = FastAPI(title=APP_NAME, version="0.1.0", openapi_url="/api/v1/openapi.json", docs_url="/api/docs")


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": APP_NAME, "timestamp": datetime.now(timezone.utc).isoformat()}


@app.get("/api")
def index() -> dict[str, object]:
    return {"name": APP_NAME, "version": app.version, "endpoints": ["/api/health"]}
