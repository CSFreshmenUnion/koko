from datetime import datetime, timezone

from fastapi import FastAPI

from app import errors
from app.routers import activities, auth, games, members, notifications, suggestions

APP_NAME = "karno-api"

app = FastAPI(title=APP_NAME, version="0.1.0", openapi_url="/api/v1/openapi.json", docs_url="/api/docs")
errors.install(app)
app.include_router(auth.router)
app.include_router(members.router)
app.include_router(activities.router)
app.include_router(notifications.router)
app.include_router(suggestions.router)
app.include_router(games.router)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": APP_NAME, "timestamp": datetime.now(timezone.utc).isoformat()}


@app.get("/api")
def index() -> dict[str, object]:
    return {"name": APP_NAME, "version": app.version, "endpoints": ["/api/health", "/api/v1/openapi.json"]}
