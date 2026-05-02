from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Space, User
from .payload import dump_payload, load_payload, merge_payload, new_space_id


def get_user_by_phone(db: Session, phone: str) -> User | None:
    return db.scalars(select(User).where(User.phone == phone)).first()


def ensure_user(db: Session, phone: str, display_name: str) -> User:
    u = get_user_by_phone(db, phone)
    if u:
        if display_name and display_name != u.display_name:
            u.display_name = display_name
            db.commit()
            db.refresh(u)
        return u
    u = User(phone=phone, display_name=display_name or "用户")
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


def ensure_default_space(db: Session, user: User) -> Space:
    sp = db.scalars(select(Space).where(Space.user_id == user.id).order_by(Space.updated_at.desc())).first()
    if sp:
        return sp
    sid = new_space_id()
    sp = Space(id=sid, user_id=user.id, payload_json="{}")
    db.add(sp)
    db.commit()
    db.refresh(sp)
    return sp


def read_space_payload(space: Space) -> dict:
    return load_payload(space.payload_json)


def write_space_payload(db: Session, space: Space, payload: dict) -> dict:
    space.payload_json = dump_payload(payload)
    space.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(space)
    return payload


def patch_space(db: Session, space: Space, patch: dict) -> dict:
    cur = read_space_payload(space)
    merged = merge_payload(cur, patch)
    return write_space_payload(db, space, merged)
