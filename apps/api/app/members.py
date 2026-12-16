from fastapi import APIRouter

from app.api_errors import MEMBER_ERRORS

router = APIRouter(prefix="/api/v1", tags=["members"], responses=MEMBER_ERRORS)
