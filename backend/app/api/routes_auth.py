"""认证路由：注册 / 登录 / 当前用户 / 用户管理（管理员）。"""
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..core.database import get_db
from ..models import AuthSession, User
from ..services import auth

router = APIRouter(prefix="/api/auth")


class RegisterBody(BaseModel):
    username: str
    password: str
    phone: str


class LoginBody(BaseModel):
    username: str
    password: str


@router.post("/register")
def register(body: RegisterBody, db: Session = Depends(get_db)):
    username = body.username.strip()
    phone = body.phone.strip()
    if len(username) < 3:
        raise HTTPException(400, "用户名至少 3 位")
    if len(body.password) < 6:
        raise HTTPException(400, "密码至少 6 位")
    if not phone:
        raise HTTPException(400, "手机号必填")
    if db.query(User).filter(User.username == username).first():
        raise HTTPException(400, "用户名已存在")
    user = User(username=username, password_hash=auth.hash_password(body.password),
                phone=phone, role="user", status="pending")
    db.add(user)
    db.commit()
    return {"ok": True, "message": "注册成功，等待管理员审批"}


@router.post("/login")
def login(body: LoginBody, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == body.username.strip()).first()
    if not user or not auth.verify_password(body.password, user.password_hash):
        raise HTTPException(401, "用户名或密码错误")
    if user.status == "pending":
        raise HTTPException(403, "账户待审批，请联系管理员")
    if user.status == "rejected":
        raise HTTPException(403, "账户已被拒绝")
    token = auth.create_session(db, user.id)
    return {"token": token, "id": user.id, "username": user.username, "role": user.role, "phone": user.phone}


@router.post("/logout")
def logout(authorization: str = Header(default=""), db: Session = Depends(get_db)):
    token = authorization.replace("Bearer", "").strip()
    sess = db.query(AuthSession).filter(AuthSession.token == token).first()
    if sess:
        db.delete(sess)
        db.commit()
    return {"ok": True}


@router.get("/me")
def me(user: User = Depends(auth.get_current_user)):
    return {"id": user.id, "username": user.username, "role": user.role, "phone": user.phone}


@router.get("/users")
def list_users(admin: User = Depends(auth.get_admin_user), db: Session = Depends(get_db)):
    users = db.query(User).order_by(User.created_at).all()
    return [{"id": u.id, "username": u.username, "phone": u.phone, "role": u.role,
             "status": u.status, "created_at": u.created_at.isoformat()} for u in users]


@router.post("/users/{user_id}/approve")
def approve_user(user_id: str, admin: User = Depends(auth.get_admin_user), db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "用户不存在")
    user.status = "approved"
    db.commit()
    return {"ok": True}


@router.post("/users/{user_id}/reject")
def reject_user(user_id: str, admin: User = Depends(auth.get_admin_user), db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "用户不存在")
    user.status = "rejected"
    db.commit()
    return {"ok": True}
