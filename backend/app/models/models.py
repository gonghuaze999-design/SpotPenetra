"""ORM 模型（对应 PRD 第 9 章数据模型）。"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..core.database import Base


def gen_id() -> str:
    return uuid.uuid4().hex


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class SourceRecord(Base):
    __tablename__ = "source_record"

    id = mapped_column(String(36), primary_key=True, default=gen_id)
    record_no = mapped_column(String(64), unique=True, index=True)
    event_time = mapped_column(DateTime, nullable=False)  # 货报发生时间（时间轴锚点）
    created_at = mapped_column(DateTime, default=utcnow)
    updated_at = mapped_column(DateTime, default=utcnow, onupdate=utcnow)

    trade_type = mapped_column(String(32), nullable=False)  # 国内现货/香港现货/境外其他地区现货
    price = mapped_column(Float, nullable=True)             # 万元/台
    currency = mapped_column(String(8), nullable=True)      # CNY/USD
    quantity = mapped_column(Integer, nullable=True)        # 台
    location = mapped_column(String(128), nullable=True)
    config_type = mapped_column(String(32), nullable=True)  # 整机SXM/整机HGX/DGX/GB300 NVL72/底板模组/芯片裸die/配件
    config_params = mapped_column(Text, nullable=True)      # JSON 字符串
    seller_entity = mapped_column(String(256), nullable=True)  # 货方主体，可空
    trade_flow = mapped_column(Text, nullable=True)
    remark = mapped_column(Text, nullable=True)  # 备注：大小合同、非标约定等
    status = mapped_column(String(16), nullable=False, default="未知")  # 已交易/暂停交易/放货中/未知
    cluster_id = mapped_column(String(36), nullable=True)
    scan_state = mapped_column(String(16), nullable=False, default="pending")  # pending/done
    owner_id = mapped_column(String(36), ForeignKey("user.id"), nullable=True)  # 归属账户（数据隔离）

    owner = relationship("User", foreign_keys=[owner_id])
    config_sheets = relationship("ConfigSheet", back_populates="source", cascade="all, delete-orphan")
    contracts = relationship("ContractTemplate", back_populates="source", cascade="all, delete-orphan")
    raw_materials = relationship("RawMaterial", back_populates="source", cascade="all, delete-orphan")
    edit_logs = relationship("EditLog", back_populates="source", cascade="all, delete-orphan")


class ConfigSheet(Base):
    __tablename__ = "config_sheet"

    id = mapped_column(String(36), primary_key=True, default=gen_id)
    source_id = mapped_column(String(36), ForeignKey("source_record.id"), nullable=False)
    kind = mapped_column(String(16), nullable=False)  # image/text/pdf
    ocr_text = mapped_column(Text, nullable=True)
    parsed_config = mapped_column(Text, nullable=True)

    source = relationship("SourceRecord", back_populates="config_sheets")
    files = relationship("ConfigSheetFile", back_populates="config_sheet", cascade="all, delete-orphan")


class ConfigSheetFile(Base):
    __tablename__ = "config_sheet_file"

    id = mapped_column(String(36), primary_key=True, default=gen_id)
    config_sheet_id = mapped_column(String(36), ForeignKey("config_sheet.id"), nullable=False)
    path = mapped_column(String(512), nullable=False)  # 相对 media/ 路径
    phash = mapped_column(String(64), nullable=True)
    dhash = mapped_column(String(64), nullable=True)
    color_hist = mapped_column(Text, nullable=True)  # 颜色直方图 JSON
    embedding = mapped_column(Text, nullable=True)   # CLIP 语义向量 JSON
    ocr_text = mapped_column(Text, nullable=True)

    config_sheet = relationship("ConfigSheet", back_populates="files")


class ContractTemplate(Base):
    __tablename__ = "contract_template"

    id = mapped_column(String(36), primary_key=True, default=gen_id)
    source_id = mapped_column(String(36), ForeignKey("source_record.id"), nullable=False)
    type = mapped_column(String(16), nullable=False)  # 主合同/居间服务合同
    note = mapped_column(Text, nullable=True)

    source = relationship("SourceRecord", back_populates="contracts")
    files = relationship("ContractFile", back_populates="contract", cascade="all, delete-orphan")


class ContractFile(Base):
    __tablename__ = "contract_file"

    id = mapped_column(String(36), primary_key=True, default=gen_id)
    contract_id = mapped_column(String(36), ForeignKey("contract_template.id"), nullable=False)
    path = mapped_column(String(512), nullable=False)
    file_hash = mapped_column(String(64), nullable=True)  # 文件字节 hash
    page_phash = mapped_column(String(64), nullable=True)  # 首页渲染 pHash
    text_content = mapped_column(Text, nullable=True)      # 抽取文本
    party_names = mapped_column(Text, nullable=True)       # 抬头/当事人 JSON

    contract = relationship("ContractTemplate", back_populates="files")


class RawMaterial(Base):
    __tablename__ = "raw_material"

    id = mapped_column(String(36), primary_key=True, default=gen_id)
    source_id = mapped_column(String(36), ForeignKey("source_record.id"), nullable=False)
    kind = mapped_column(String(16), nullable=False)  # image/chat/text
    content = mapped_column(Text, nullable=True)
    paths = mapped_column(Text, nullable=True)  # JSON 数组，图片路径

    source = relationship("SourceRecord", back_populates="raw_materials")


class EditLog(Base):
    __tablename__ = "edit_log"

    id = mapped_column(String(36), primary_key=True, default=gen_id)
    source_id = mapped_column(String(36), ForeignKey("source_record.id"), nullable=False)
    field = mapped_column(String(64), nullable=False)
    old_value = mapped_column(Text, nullable=True)
    new_value = mapped_column(Text, nullable=True)
    note = mapped_column(Text, nullable=True)
    edited_at = mapped_column(DateTime, default=utcnow)

    source = relationship("SourceRecord", back_populates="edit_logs")


class Link(Base):
    __tablename__ = "link"

    id = mapped_column(String(36), primary_key=True, default=gen_id)
    source_a_id = mapped_column(String(36), ForeignKey("source_record.id"), nullable=False)
    source_b_id = mapped_column(String(36), ForeignKey("source_record.id"), nullable=False)
    type = mapped_column(String(16), nullable=False)  # same_source/same_batch/same_owner/same_config/suspected
    dimension_scores = mapped_column(Text, nullable=True)  # JSON {image,contract,content,trade,owner,spatio,overall}
    evidence = mapped_column(Text, nullable=True)          # JSON
    confidence = mapped_column(Float, nullable=True)
    status = mapped_column(String(16), nullable=False, default="pending")  # pending/confirmed/rejected
    created_at = mapped_column(DateTime, default=utcnow)
    confirmed_at = mapped_column(DateTime, nullable=True)


class Cluster(Base):
    __tablename__ = "cluster"

    id = mapped_column(String(36), primary_key=True, default=gen_id)
    label = mapped_column(String(128), nullable=True)
    created_at = mapped_column(DateTime, default=utcnow)


class User(Base):
    __tablename__ = "user"

    id = mapped_column(String(36), primary_key=True, default=gen_id)
    username = mapped_column(String(64), unique=True, nullable=False, index=True)
    password_hash = mapped_column(String(160), nullable=False)
    phone = mapped_column(String(32), nullable=True)
    role = mapped_column(String(16), nullable=False, default="user")  # admin / user
    status = mapped_column(String(16), nullable=False, default="approved")  # approved / disabled
    created_at = mapped_column(DateTime, default=utcnow)


class AuthSession(Base):
    __tablename__ = "auth_session"

    id = mapped_column(String(36), primary_key=True, default=gen_id)
    token = mapped_column(String(64), unique=True, nullable=False, index=True)
    user_id = mapped_column(String(36), ForeignKey("user.id"), nullable=False)
    created_at = mapped_column(DateTime, default=utcnow)
    expires_at = mapped_column(DateTime, nullable=False)


# ---------- 二期：买家管理 / 标签 / 跟单 ----------

class Buyer(Base):
    __tablename__ = "buyer"

    id = mapped_column(String(36), primary_key=True, default=gen_id)
    owner_id = mapped_column(String(36), ForeignKey("user.id"), nullable=False, index=True)
    name = mapped_column(String(128), nullable=False)          # 缺省名称（主体名缩写）
    entity_name = mapped_column(String(256), nullable=True)    # 主体名称
    credit_code = mapped_column(String(64), nullable=True)     # 统一社会信用代码
    reg_capital = mapped_column(String(64), nullable=True)     # 注册资本（字符串，避免精度问题）
    reg_date = mapped_column(String(32), nullable=True)        # 注册时间
    address = mapped_column(String(256), nullable=True)
    legal_rep = mapped_column(String(128), nullable=True)      # 法定代表人
    contact_name = mapped_column(String(128), nullable=True)
    contact_wechat = mapped_column(String(128), nullable=True)
    contact_role = mapped_column(String(16), nullable=True)    # buyer 买家 / middleman 中间人
    contact_phone = mapped_column(String(32), nullable=True)
    remark = mapped_column(Text, nullable=True)
    created_at = mapped_column(DateTime, default=utcnow)
    updated_at = mapped_column(DateTime, default=utcnow, onupdate=utcnow)

    attachments = relationship("BuyerAttachment", back_populates="buyer", cascade="all, delete-orphan")


class BuyerAttachment(Base):
    __tablename__ = "buyer_attachment"

    id = mapped_column(String(36), primary_key=True, default=gen_id)
    buyer_id = mapped_column(String(36), ForeignKey("buyer.id"), nullable=False, index=True)
    kind = mapped_column(String(16), nullable=False)  # license/bank/video/intro
    path = mapped_column(String(512), nullable=False)
    mime = mapped_column(String(64), nullable=True)
    created_at = mapped_column(DateTime, default=utcnow)

    buyer = relationship("Buyer", back_populates="attachments")


class BuyerTag(Base):
    """买家标签库（按账户隔离，owner_id 归属）。"""
    __tablename__ = "buyer_tag"

    id = mapped_column(String(36), primary_key=True, default=gen_id)
    owner_id = mapped_column(String(36), ForeignKey("user.id"), nullable=False, index=True)
    name = mapped_column(String(64), nullable=False)
    created_at = mapped_column(DateTime, default=utcnow)


class BuyerTagLink(Base):
    __tablename__ = "buyer_tag_link"

    buyer_id = mapped_column(String(36), ForeignKey("buyer.id"), primary_key=True)
    tag_id = mapped_column(String(36), ForeignKey("buyer_tag.id"), primary_key=True)


class Deal(Base):
    """跟单：把货源与买家匹配，形成一次有有效期的跟进动作。"""
    __tablename__ = "deal"

    id = mapped_column(String(36), primary_key=True, default=gen_id)
    owner_id = mapped_column(String(36), ForeignKey("user.id"), nullable=False, index=True)
    source_id = mapped_column(String(36), ForeignKey("source_record.id"), nullable=False)
    buyer_id = mapped_column(String(36), ForeignKey("buyer.id"), nullable=False)
    title = mapped_column(String(256), nullable=True)
    status = mapped_column(String(16), nullable=False, default="active")  # active/won/paused/ended/lost
    expires_at = mapped_column(DateTime, nullable=False)  # 跟单有效期（货源「重点跟进」据此判断）
    remark = mapped_column(Text, nullable=True)
    created_at = mapped_column(DateTime, default=utcnow)
    updated_at = mapped_column(DateTime, default=utcnow, onupdate=utcnow)
    completed_at = mapped_column(DateTime, nullable=True)

    logs = relationship("DealLog", back_populates="deal", cascade="all, delete-orphan")


class DealLog(Base):
    __tablename__ = "deal_log"

    id = mapped_column(String(36), primary_key=True, default=gen_id)
    deal_id = mapped_column(String(36), ForeignKey("deal.id"), nullable=False, index=True)
    content = mapped_column(Text, nullable=False)
    created_at = mapped_column(DateTime, default=utcnow)

    deal = relationship("Deal", back_populates="logs")
