from uuid import UUID

from fastapi import Header

MOCK_USER_ID = UUID("00000000-0000-0000-0000-000000000001")


async def get_current_user_id(authorization: str = Header(default="")) -> UUID:
    return MOCK_USER_ID
