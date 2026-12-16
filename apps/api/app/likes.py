from fastapi import APIRouter

from app.api_errors import MEMBER_ERRORS

router = APIRouter(prefix="/api/v1/posts", tags=["likes"], responses=MEMBER_ERRORS)
