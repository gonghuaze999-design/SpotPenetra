"""认证：密码哈希（scrypt）、会话 token、当前用户/管理员依赖。"""
import hashlib
import secrets
from datetime import datetime, timedelta

from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session

from ..core.database import get_db
from ..models import AuthSession, User

SESSION_DAYS = 30


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    h = hashlib.scrypt(password.encode(), salt=salt, n=16384, r=8, p=1, dklen=64)
    return salt.hex() + ":" + h.hex()


def verify_password(password: str, stored: str) -> bool:
    try:
        salt_hex, h_hex = stored.split(":", 1)
        h = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt_hex), n=16384, r=8, p=1, dklen=64)
        return secrets.compare_digest(h.hex(), h_hex)
    except Exception:
        return False


def create_session(db: Session, user_id: str) -> str:
    token = secrets.token_hex(32)
    db.add(AuthSession(token=token, user_id=user_id,
                       expires_at=datetime.utcnow() + timedelta(days=SESSION_DAYS)))
    db.commit()
    return token


def get_current_user(authorization: str = Header(default=""), db: Session = Depends(get_db)) -> User:
    token = authorization.replace("Bearer", "").strip()
    if not token:
        raise HTTPException(401, "未登录")
    sess = db.query(AuthSession).filter(AuthSession.token == token).first()
    if not sess or sess.expires_at < datetime.utcnow():
        raise HTTPException(401, "登录已过期")
    user = db.get(User, sess.user_id)
    if not user or user.status != "approved":
        raise HTTPException(401, "账户已停用，请联系管理员")
    return user


def get_admin_user(user: User = Depends(get_current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(403, "需要管理员权限")
    return user


def get_owner_filter(user: User, scope: str = "self"):
    """读操作的可见范围：非 admin 恒只看自己；admin 在 scope=all 时不过滤（返回 None）。"""
    if user.role == "admin" and scope == "all":
        return None
    return user.id
