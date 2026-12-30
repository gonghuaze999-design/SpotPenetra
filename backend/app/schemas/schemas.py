"""Pydantic 请求/响应模型。"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, List, Optional

from pydantic import BaseModel, Field, field_serializer, field_validator


class SourceCreate(BaseModel):
    trade_type: str
    event_time: Optional[datetime] = None
    price: Optional[float] = None          # 万元/台
    currency: Optional[str] = None         # CNY/USD
    quantity: Optional[int] = None
    location: Optional[str] = None
    config_type: Optional[str] = None
    config_params: Optional[dict] = None
    seller_entity: Optional[str] = None
    trade_flow: Optional[str] = None
    remark: Optional[str] = None
    status: str = "未知"


class SourceUpdate(BaseModel):
    trade_type: Optional[str] = None
    event_time: Optional[datetime] = None
    price: Optional[float] = None
    currency: Optional[str] = None
    quantity: Optional[int] = None
    location: Optional[str] = None
    config_type: Optional[str] = None
    config_params: Optional[dict] = None
    seller_entity: Optional[str] = None
    trade_flow: Optional[str] = None
    remark: Optional[str] = None
    status: Optional[str] = None
    note: Optional[str] = None             # 编辑备注，写入 EditLog


class SourceOut(BaseModel):
    id: str
    record_no: str
    event_time: datetime
    created_at: datetime
    updated_at: datetime
    trade_type: str
    price: Optional[float] = None
    currency: Optional[str] = None
    quantity: Optional[int] = None
    location: Optional[str] = None
    config_type: Optional[str] = None
    config_params: Optional[Any] = None
    seller_entity: Optional[str] = None
    trade_flow: Optional[str] = None
    remark: Optional[str] = None
    status: str
    cluster_id: Optional[str] = None
    scan_state: str
    owner_id: Optional[str] = None
    owner_name: Optional[str] = None
    follow_expires: Optional[datetime] = None   # 重点跟进：活跃跟单的最早到期时间（无则 None）

    class Config:
        from_attributes = True

    @field_validator("config_params", mode="before")
    @classmethod
    def _parse_config_params(cls, v):
        if isinstance(v, str):
            try:
                return json.loads(v)
            except json.JSONDecodeError:
                return None
        return v

    @field_serializer("event_time", "created_at", "updated_at", "follow_expires")
    def _serialize_dt(self, dt, _info):
        if dt is None:
            return None
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.isoformat()


class LinkCreate(BaseModel):
    source_a_id: str
    source_b_id: str
    type: str = "suspected"
    confidence: Optional[float] = None


class ParseOut(BaseModel):
    """Gemini 解析结果，结构化货源字段 + 各字段置信度。"""
    trade_type: Optional[str] = None
    price: Optional[float] = None
    currency: Optional[str] = None
    quantity: Optional[int] = None
    location: Optional[str] = None
    config_type: Optional[str] = None
    config_params: Optional[dict] = None
    seller_entity: Optional[str] = None
    trade_flow: Optional[str] = None
    status: Optional[str] = None
    fields_confidence: Optional[dict] = None
    raw: Optional[dict] = None


# ---------- 二期：买家 / 跟单 ----------

class BuyerCreate(BaseModel):
    name: str
    entity_name: Optional[str] = None
    credit_code: Optional[str] = None
    reg_capital: Optional[str] = None
    reg_date: Optional[str] = None
    address: Optional[str] = None
    legal_rep: Optional[str] = None
    contact_name: Optional[str] = None
    contact_wechat: Optional[str] = None
    contact_role: Optional[str] = None   # buyer 买家 / middleman 中间人
    contact_phone: Optional[str] = None
    remark: Optional[str] = None
    tag_ids: Optional[List[str]] = None


class BuyerUpdate(BaseModel):
    name: Optional[str] = None
    entity_name: Optional[str] = None
    credit_code: Optional[str] = None
    reg_capital: Optional[str] = None
    reg_date: Optional[str] = None
    address: Optional[str] = None
    legal_rep: Optional[str] = None
    contact_name: Optional[str] = None
    contact_wechat: Optional[str] = None
    contact_role: Optional[str] = None
    contact_phone: Optional[str] = None
    remark: Optional[str] = None
    tag_ids: Optional[List[str]] = None


class DealCreate(BaseModel):
    source_id: str
    buyer_id: str
    title: Optional[str] = None
    expires_in_days: Optional[int] = 7   # 有效期天数，默认 7
    remark: Optional[str] = None


class DealUpdate(BaseModel):
    title: Optional[str] = None
    status: Optional[str] = None
    expires_in_days: Optional[int] = None  # 续期/改期：从现在起 N 天
    remark: Optional[str] = None
