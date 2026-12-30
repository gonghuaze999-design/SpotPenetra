"""二期：跟单路由（货源×买家匹配、日志、完结/续期）+ 货源「重点跟进」派生标记。"""
import json
import uuid
from datetime import datetime, timedelta, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, Form, HTTPException
from sqlalchemy.orm import Session

from ..core.database import get_db
from ..models import Buyer, BuyerTag, BuyerTagLink, Deal, DealLog, SourceRecord, User
from ..schemas.schemas import DealCreate, DealUpdate
from ..services import auth

router = APIRouter(dependencies=[Depends(auth.get_current_user)])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def active_deal_map(db: Session, owner_id: Optional[str] = None) -> dict:
    """返回 {source_id: 最早 expires_at}，仅统计 status=active 的跟单。

    用于货源「重点跟进」标记：owner_id 为 None 表示不过滤（admin「全部」视图）。
    """
    q = db.query(Deal).filter(Deal.status == "active")
    if owner_id:
        q = q.filter(Deal.owner_id == owner_id)
    m: dict[str, datetime] = {}
    for d in q.all():
        if d.source_id not in m or d.expires_at < m[d.source_id]:
            m[d.source_id] = d.expires_at
    return m


def _deal_or_404(db: Session, deal_id: str) -> Deal:
    d = db.get(Deal, deal_id)
    if not d:
        raise HTTPException(status_code=404, detail="跟单不存在")
    return d


def _assert_owner(d: Deal, user: User) -> None:
    if d.owner_id != user.id:
        raise HTTPException(status_code=403, detail="无权操作他人跟单")


def _assert_readable(d: Deal, user: User, scope: str) -> None:
    owner = auth.get_owner_filter(user, scope)
    if owner and d.owner_id != owner:
        raise HTTPException(status_code=403, detail="无权查看他人跟单")


def _source_summary(db: Session, s: SourceRecord) -> dict:
    owner = db.get(User, s.owner_id) if s.owner_id else None
    cp = None
    if s.config_params:
        try:
            cp = json.loads(s.config_params)
        except json.JSONDecodeError:
            cp = None
    return {
        "id": s.id, "record_no": s.record_no, "config_type": s.config_type,
        "config_params": cp, "price": s.price, "currency": s.currency,
        "quantity": s.quantity, "location": s.location, "status": s.status,
        "seller_entity": s.seller_entity, "owner_name": owner.username if owner else None,
    }


def _buyer_summary(db: Session, b: Buyer) -> dict:
    links = db.query(BuyerTagLink).filter(BuyerTagLink.buyer_id == b.id).all()
    tag_ids = [l.tag_id for l in links]
    tags = [t.name for t in db.query(BuyerTag).filter(BuyerTag.id.in_(tag_ids)).all()] if tag_ids else []
    return {
        "id": b.id, "name": b.name, "entity_name": b.entity_name,
        "contact_name": b.contact_name, "contact_wechat": b.contact_wechat,
        "contact_role": b.contact_role, "tags": tags,
    }


def _deal_out(db: Session, d: Deal, with_logs: bool = False) -> dict:
    source = db.get(SourceRecord, d.source_id)
    buyer = db.get(Buyer, d.buyer_id)
    out = {
        "id": d.id,
        "owner_id": d.owner_id,
        "source_id": d.source_id,
        "buyer_id": d.buyer_id,
        "title": d.title,
        "status": d.status,
        "expires_at": d.expires_at,
        "remark": d.remark,
        "created_at": d.created_at,
        "updated_at": d.updated_at,
        "completed_at": d.completed_at,
        "source": _source_summary(db, source) if source else None,
        "buyer": _buyer_summary(db, buyer) if buyer else None,
    }
    if with_logs:
        logs = db.query(DealLog).filter(DealLog.deal_id == d.id).order_by(DealLog.created_at.desc()).all()
        out["logs"] = [{"id": l.id, "content": l.content, "created_at": l.created_at} for l in logs]
    return out


@router.get("/deals")
def list_deals(
    status: Optional[str] = None,
    scope: str = "self",
    db: Session = Depends(get_db),
    user: User = Depends(auth.get_current_user),
):
    q = db.query(Deal)
    owner = auth.get_owner_filter(user, scope)
    if owner:
        q = q.filter(Deal.owner_id == owner)
    if status:
        q = q.filter(Deal.status == status)
    return [_deal_out(db, d) for d in q.order_by(Deal.created_at.desc()).all()]


@router.post("/deals")
def create_deal(
    payload: DealCreate,
    db: Session = Depends(get_db),
    user: User = Depends(auth.get_current_user),
):
    source = db.get(SourceRecord, payload.source_id)
    buyer = db.get(Buyer, payload.buyer_id)
    if not source:
        raise HTTPException(404, "货源不存在")
    if not buyer:
        raise HTTPException(404, "买家不存在")
    if source.owner_id != user.id:
        raise HTTPException(403, "只能对本人名下的货源建跟单")
    if buyer.owner_id != user.id:
        raise HTTPException(403, "只能与本人名下的买家建跟单")
    days = payload.expires_in_days if payload.expires_in_days is not None else 7
    d = Deal(
        id=uuid.uuid4().hex,
        owner_id=user.id,
        source_id=payload.source_id,
        buyer_id=payload.buyer_id,
        title=payload.title,
        status="active",
        expires_at=_utcnow() + timedelta(days=max(0, days)),
        remark=payload.remark,
    )
    db.add(d)
    db.commit()
    db.refresh(d)
    return _deal_out(db, d, with_logs=True)


@router.get("/deals/{deal_id}")
def get_deal(
    deal_id: str,
    scope: str = "self",
    db: Session = Depends(get_db),
    user: User = Depends(auth.get_current_user),
):
    d = _deal_or_404(db, deal_id)
    _assert_readable(d, user, scope)
    return _deal_out(db, d, with_logs=True)


@router.patch("/deals/{deal_id}")
def update_deal(
    deal_id: str,
    payload: DealUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(auth.get_current_user),
):
    d = _deal_or_404(db, deal_id)
    _assert_owner(d, user)
    updates = payload.model_dump(exclude_unset=True)
    days = updates.pop("expires_in_days", None)
    new_status = updates.pop("status", None)
    for field, value in updates.items():
        setattr(d, field, value)
    if days is not None:
        d.expires_at = _utcnow() + timedelta(days=max(0, days))
    if new_status is not None:
        d.status = new_status
        # 离开 active 视为完结，记录完结时间
        if new_status != "active":
            d.completed_at = _utcnow()
        else:
            d.completed_at = None
    db.commit()
    db.refresh(d)
    return _deal_out(db, d, with_logs=True)


@router.delete("/deals/{deal_id}")
def delete_deal(
    deal_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(auth.get_current_user),
):
    d = _deal_or_404(db, deal_id)
    _assert_owner(d, user)
    db.delete(d)  # 级联删除日志
    db.commit()
    return {"ok": True}


@router.post("/deals/{deal_id}/logs")
def add_deal_log(
    deal_id: str,
    content: str = Form(...),
    db: Session = Depends(get_db),
    user: User = Depends(auth.get_current_user),
):
    d = _deal_or_404(db, deal_id)
    _assert_owner(d, user)
    content = (content or "").strip()
    if not content:
        raise HTTPException(400, "备注内容不能为空")
    log = DealLog(id=uuid.uuid4().hex, deal_id=deal_id, content=content)
    db.add(log)
    db.commit()
    return {"ok": True, "id": log.id}
