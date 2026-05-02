from typing import Annotated

import jwt
from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session

from .auth_util import decode_token
from .database import get_db
from .models import Space, User


def _bearer_token(authorization: str | None = Header(None)) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="missing_token")
    return authorization[7:].strip()


def get_current_context(
    db: Annotated[Session, Depends(get_db)],
    token: Annotated[str, Depends(_bearer_token)],
):
    try:
        payload = decode_token(token)
    except jwt.exceptions.PyJWTError:
        raise HTTPException(status_code=401, detail="invalid_token") from None
    uid = int(payload.get("sub") or 0)
    space_id = str(payload.get("space_id") or "")
    if not uid or not space_id:
        raise HTTPException(status_code=401, detail="invalid_token")
    user = db.get(User, uid)
    if not user:
        raise HTTPException(status_code=401, detail="user_not_found")
    space = db.get(Space, space_id)
    if not space or space.user_id != user.id:
        raise HTTPException(status_code=403, detail="space_forbidden")
    return user, space


CurrentContext = Annotated[tuple[User, Space], Depends(get_current_context)]
