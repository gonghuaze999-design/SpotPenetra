"""二期：买家管理路由（CRUD / 营业执照 OCR / 附件 / 标签库）。"""
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from ..core import config
from ..core.database import get_db
from ..models import Buyer, BuyerAttachment, BuyerTag, BuyerTagLink, User
from ..schemas.schemas import BuyerCreate, BuyerUpdate
from ..services import auth, gemini_client

router = APIRouter(dependencies=[Depends(auth.get_current_user)])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _mime_of(filename: str) -> str:
    lower = (filename or "").lower()
    if lower.endswith(".png"):
        return "image/png"
    if lower.endswith((".jpg", ".jpeg")):
        return "image/jpeg"
    if lower.endswith(".webp"):
        return "image/webp"
    if lower.endswith((".mp4", ".mov")):
        return "video/mp4"
    if lower.endswith(".pdf"):
        return "application/pdf"
    if lower.endswith(".docx"):
        return "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    if lower.endswith(".doc"):
        return "application/msword"
    return "application/octet-stream"


def _display_name(path: str) -> str:
    name = (path or "").split("/")[-1]
    if "_" in name and len(name.split("_", 1)[0]) == 32:
        return name.split("_", 1)[1]
    return name


def _save_buyer_media(buyer_id: str, filename: str, data: bytes) -> str:
    safe_name = Path(filename).name
    rel = f"buyers/{buyer_id}/{uuid.uuid4().hex}_{safe_name}"
    target = config.MEDIA_DIR / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    return rel


def _buyer_or_404(db: Session, buyer_id: str) -> Buyer:
    b = db.get(Buyer, buyer_id)
    if not b:
        raise HTTPException(status_code=404, detail="买家不存在")
    return b


def _assert_owner(b: Buyer, user: User) -> None:
    if b.owner_id != user.id:
        raise HTTPException(status_code=403, detail="无权操作他人买家")


def _assert_readable(b: Buyer, user: User, scope: str) -> None:
    owner = auth.get_owner_filter(user, scope)
    if owner and b.owner_id != owner:
        raise HTTPException(status_code=403, detail="无权查看他人买家")


def _buyer_out(b: Buyer, db: Session) -> dict:
    links = db.query(BuyerTagLink).filter(BuyerTagLink.buyer_id == b.id).all()
    tag_ids = [l.tag_id for l in links]
    tags = []
    if tag_ids:
        for t in db.query(BuyerTag).filter(BuyerTag.id.in_(tag_ids)).all():
            tags.append({"id": t.id, "name": t.name})
    atts = db.query(BuyerAttachment).filter(BuyerAttachment.buyer_id == b.id).all()
    return {
        "id": b.id,
        "owner_id": b.owner_id,
        "name": b.name,
        "entity_name": b.entity_name,
        "credit_code": b.credit_code,
        "reg_capital": b.reg_capital,
        "reg_date": b.reg_date,
        "address": b.address,
        "legal_rep": b.legal_rep,
        "contact_name": b.contact_name,
        "contact_wechat": b.contact_wechat,
        "contact_role": b.contact_role,
        "contact_phone": b.contact_phone,
        "remark": b.remark,
        "tags": tags,
        "attachments": [{"id": a.id, "kind": a.kind, "name": _display_name(a.path), "mime": a.mime} for a in atts],
        "created_at": b.created_at,
        "updated_at": b.updated_at,
    }


def _apply_tags(db: Session, buyer_id: str, tag_ids: Optional[List[str]]) -> None:
    """按 tag_ids 重建关联；tag_ids 里可能有新标签名（不在库里则自动创建）。"""
    db.query(BuyerTagLink).filter(BuyerTagLink.buyer_id == buyer_id).delete()
    for tid in (tag_ids or []):
        tid = (tid or "").strip()
        if not tid:
            continue
        # 若是已存在的标签 id 直接用；否则当作新标签名创建
        existing = db.get(BuyerTag, tid)
        if existing:
            db.add(BuyerTagLink(buyer_id=buyer_id, tag_id=existing.id))
        else:
            tag = BuyerTag(id=uuid.uuid4().hex, owner_id=db.get(Buyer, buyer_id).owner_id, name=tid)
            db.add(tag)
            db.flush()
            db.add(BuyerTagLink(buyer_id=buyer_id, tag_id=tag.id))


@router.post("/buyers/license-ocr")
async def license_ocr(file: UploadFile = File(...)):
    """上传营业执照图片，Gemini 识别主体信息，返回字段（识别结果无论成败都由用户确认后入库）。"""
    data = await file.read()
    mime = _mime_of(file.filename or "")
    result = gemini_client.parse_license([(data, mime)])
    return result


@router.get("/buyers")
def list_buyers(
    scope: str = "self",
    db: Session = Depends(get_db),
    user: User = Depends(auth.get_current_user),
):
    q = db.query(Buyer)
    owner = auth.get_owner_filter(user, scope)
    if owner:
        q = q.filter(Buyer.owner_id == owner)
    return [_buyer_out(b, db) for b in q.order_by(Buyer.created_at.desc()).all()]


@router.post("/buyers")
def create_buyer(
    payload: BuyerCreate,
    db: Session = Depends(get_db),
    user: User = Depends(auth.get_current_user),
):
    b = Buyer(
        id=uuid.uuid4().hex,
        owner_id=user.id,
        name=payload.name.strip(),
        entity_name=payload.entity_name,
        credit_code=payload.credit_code,
        reg_capital=payload.reg_capital,
        reg_date=payload.reg_date,
        address=payload.address,
        legal_rep=payload.legal_rep,
        contact_name=payload.contact_name,
        contact_wechat=payload.contact_wechat,
        contact_role=payload.contact_role,
        contact_phone=payload.contact_phone,
        remark=payload.remark,
    )
    db.add(b)
    db.flush()
    _apply_tags(db, b.id, payload.tag_ids)
    db.commit()
    db.refresh(b)
    return _buyer_out(b, db)


@router.get("/buyers/{buyer_id}")
def get_buyer(
    buyer_id: str,
    scope: str = "self",
    db: Session = Depends(get_db),
    user: User = Depends(auth.get_current_user),
):
    b = _buyer_or_404(db, buyer_id)
    _assert_readable(b, user, scope)
    return _buyer_out(b, db)


@router.patch("/buyers/{buyer_id}")
def update_buyer(
    buyer_id: str,
    payload: BuyerUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(auth.get_current_user),
):
    b = _buyer_or_404(db, buyer_id)
    _assert_owner(b, user)
    updates = payload.model_dump(exclude_unset=True)
    tag_ids = updates.pop("tag_ids", None)
    for field, value in updates.items():
        if value is not None or field == "name":
            setattr(b, field, value)
    if tag_ids is not None:
        _apply_tags(db, b.id, tag_ids)
    db.commit()
    db.refresh(b)
    return _buyer_out(b, db)


@router.delete("/buyers/{buyer_id}")
def delete_buyer(
    buyer_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(auth.get_current_user),
):
    b = _buyer_or_404(db, buyer_id)
    _assert_owner(b, user)
    db.query(BuyerTagLink).filter(BuyerTagLink.buyer_id == buyer_id).delete()
    db.delete(b)
    db.commit()
    # 清理媒体目录
    import shutil
    shutil.rmtree(config.MEDIA_DIR / "buyers" / buyer_id, ignore_errors=True)
    return {"ok": True}


@router.post("/buyers/{buyer_id}/attachments")
async def upload_buyer_attachments(
    buyer_id: str,
    kind: str = Form(default="license"),
    files: List[UploadFile] = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(auth.get_current_user),
):
    """上传买家附件：license 营业执照 / bank 银行截图 / video 验资视频 / intro 企业介绍。"""
    b = _buyer_or_404(db, buyer_id)
    _assert_owner(b, user)
    saved = []
    for f in files:
        data = await f.read()
        rel = _save_buyer_media(buyer_id, f.filename or kind, data)
        att = BuyerAttachment(id=uuid.uuid4().hex, buyer_id=buyer_id, kind=kind,
                              path=rel, mime=_mime_of(f.filename or ""))
        db.add(att)
        saved.append(att.id)
    db.commit()
    return {"ok": True, "ids": saved}


@router.get("/buyers/{buyer_id}/attachments/{att_id}/content")
def get_buyer_attachment_content(
    buyer_id: str,
    att_id: str,
    scope: str = "self",
    db: Session = Depends(get_db),
    user: User = Depends(auth.get_current_user),
):
    b = _buyer_or_404(db, buyer_id)
    _assert_readable(b, user, scope)
    att = db.get(BuyerAttachment, att_id)
    if not att or att.buyer_id != buyer_id:
        raise HTTPException(404, "附件不存在")
    path = config.MEDIA_DIR / att.path
    if not path.exists():
        raise HTTPException(404, "文件已丢失")
    return FileResponse(path, media_type=att.mime or "application/octet-stream")


@router.delete("/buyers/{buyer_id}/attachments/{att_id}")
def delete_buyer_attachment(
    buyer_id: str,
    att_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(auth.get_current_user),
):
    b = _buyer_or_404(db, buyer_id)
    _assert_owner(b, user)
    att = db.get(BuyerAttachment, att_id)
    if not att or att.buyer_id != buyer_id:
        raise HTTPException(404, "附件不存在")
    path = config.MEDIA_DIR / att.path
    db.delete(att)
    db.commit()
    if path.exists():
        path.unlink()
    return {"ok": True}


@router.get("/buyer-tags")
def list_buyer_tags(
    db: Session = Depends(get_db),
    user: User = Depends(auth.get_current_user),
):
    """当前账户的标签库。"""
    tags = db.query(BuyerTag).filter(BuyerTag.owner_id == user.id).order_by(BuyerTag.created_at).all()
    return [{"id": t.id, "name": t.name} for t in tags]


@router.post("/buyer-tags")
def create_buyer_tag(
    name: str = Form(...),
    db: Session = Depends(get_db),
    user: User = Depends(auth.get_current_user),
):
    name = (name or "").strip()
    if not name:
        raise HTTPException(400, "标签名不能为空")
    existing = db.query(BuyerTag).filter(BuyerTag.owner_id == user.id, BuyerTag.name == name).first()
    if existing:
        return {"id": existing.id, "name": existing.name}
    tag = BuyerTag(id=uuid.uuid4().hex, owner_id=user.id, name=name)
    db.add(tag)
    db.commit()
    return {"id": tag.id, "name": tag.name}
