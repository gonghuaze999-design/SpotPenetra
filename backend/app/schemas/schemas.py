"""Pydantic 请求/响应模型。"""
from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, Field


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

    class Config:
        from_attributes = True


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
