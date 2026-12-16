from fastapi import APIRouter

from app.api_errors import MEMBER_ERRORS

router = APIRouter(prefix="/api/v1/activities", tags=["activity-posts"], responses=MEMBER_ERRORS)
