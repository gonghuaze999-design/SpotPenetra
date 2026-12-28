"""生成标准测试货源数据（event_time 全部在 2026-11-30 之前）。

用法：cd backend && .venv/bin/python seed_test_data.py
作用：清空现有数据 + media，重建一套覆盖各场景的测试货源，便于测试：
  - 型号门槛（B300/H200/B200/GB300/GB200/H200 SXM模组）
  - 同批货多次转卖（血缘）+ 疑似空单
  - 品牌/显存规格/网卡/散热/整机状态 差异
  - 交易类型/币种/状态/大小合同备注 多样性
  - 配置单图片指纹（同批同图）+ 合同指纹（同批同合同）
"""
import hashlib
import json
import random
import shutil
import uuid
from datetime import datetime, timezone
from io import BytesIO

from PIL import Image, ImageDraw

from app.core import config
from app.core.database import SessionLocal
from app.models import (
    Cluster, ConfigSheet, ConfigSheetFile, ContractFile, ContractTemplate,
    EditLog, Link, RawMaterial, SourceRecord,
)
from app.services import contract_text, images

db = SessionLocal()


def _dt(m, d, h=10):
    return datetime(2026, m, d, h, 0, tzinfo=timezone.utc)


def _img(text):
    rnd = random.Random(int(hashlib.md5(text.encode("utf-8")).hexdigest()[:8], 16))
    img = Image.new("RGB", (540, 340), (24, 32, 44))
    dr = ImageDraw.Draw(img)
    # 种子化随机纹理：同文本同纹理，不同文本纹理迥异（让 dHash 能区分）
    for _ in range(50):
        x0 = rnd.randint(0, 520)
        y0 = rnd.randint(0, 320)
        x1 = x0 + rnd.randint(15, 120)
        y1 = y0 + rnd.randint(8, 55)
        c = (rnd.randint(35, 210), rnd.randint(35, 210), rnd.randint(35, 210))
        dr.rectangle([x0, y0, x1, y1], fill=c)
    dr.rectangle([14, 14, 526, 326], outline=(220, 228, 236))
    dr.text((28, 24), "现货报价单", fill=(255, 255, 255))
    for i, line in enumerate(text.split("\n")):
        dr.text((28, 64 + i * 30), line, fill=(255, 255, 255))
    buf = BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def reset():
    """只清空 2026-11-30 之前的测试数据，绝不删除用户录入的真实货源。"""
    cutoff = datetime(2026, 11, 30, tzinfo=timezone.utc)
    test_ids = []
    for s in db.query(SourceRecord).all():
        et = s.event_time
        if et.tzinfo is None:
            et = et.replace(tzinfo=timezone.utc)
        if et < cutoff:
            test_ids.append(s.id)
    for sid in test_ids:
        db.query(Link).filter((Link.source_a_id == sid) | (Link.source_b_id == sid)).delete()
        rec = db.get(SourceRecord, sid)
        if rec:
            db.delete(rec)
        shutil.rmtree(config.MEDIA_DIR / sid, ignore_errors=True)
    db.commit()


def add(no, dt, trade_type, price, currency, quantity, location, config_type, cp,
        seller=None, status="放货中", remark=None, flow=None, img_text=None, contract=None):
    sid = uuid.uuid4().hex
    db.add(SourceRecord(
        id=sid, record_no=no, event_time=dt, created_at=dt, updated_at=dt,
        trade_type=trade_type, price=price, currency=currency, quantity=quantity,
        location=location, config_type=config_type,
        config_params=json.dumps(cp, ensure_ascii=False) if cp else None,
        seller_entity=seller, trade_flow=flow, remark=remark, status=status, scan_state="done",
    ))
    fdir = config.MEDIA_DIR / sid
    if img_text:
        data = _img(img_text)
        fdir.mkdir(parents=True, exist_ok=True)
        (fdir / "config.png").write_bytes(data)
        sheet = ConfigSheet(id=uuid.uuid4().hex, source_id=sid, kind="image")
        db.add(sheet)
        db.add(ConfigSheetFile(id=uuid.uuid4().hex, config_sheet_id=sheet.id,
                               path=f"{sid}/config.png", phash=images.dhash(data), dhash=images.ahash(data)))
    if contract:
        cb = contract.encode("utf-8")
        fdir.mkdir(parents=True, exist_ok=True)
        (fdir / "contract.pdf").write_bytes(cb)
        tpl = ContractTemplate(id=uuid.uuid4().hex, source_id=sid, type="主合同")
        db.add(tpl)
        text = contract_text.extract_text(cb, "contract.pdf")
        db.add(ContractFile(id=uuid.uuid4().hex, contract_id=tpl.id,
                            path=f"{sid}/contract.pdf", file_hash=hashlib.sha256(cb).hexdigest(),
                            text_content=text or None,
                            party_names=json.dumps(contract_text.extract_parties(text), ensure_ascii=False) if text else None))


# ============ 共用指纹（同批货同图同合同）============
IMG_B300_4T = "超微 B300\n288GB HBM3e 4T\nCX8 800G\n液冷\n128台"
CONTRACT_B300 = "主合同：超微 B300 4T CX8 液冷整机 128台，交付香港仓，含税，账期30天"

reset()

# ============ 批次1：超微 B300 4T CX8 液冷 —— 同批货 3 次转卖 + 1 条疑似空单 ============
add("SP-20261012-001", _dt(10, 12), "香港现货", 2100, "CNY", 128, "香港", "B300",
    {"brand": "超微", "memory_spec": "4T", "network": "CX8", "cooling": "液冷"},
    seller="深圳算力科技A", status="已交易", remark="大合同2100/小合同1800",
    img_text=IMG_B300_4T, contract=CONTRACT_B300)
add("SP-20261020-002", _dt(10, 20), "香港现货", 2200, "CNY", 128, "香港", "B300",
    {"brand": "超微", "memory_spec": "4T", "network": "CX8", "cooling": "液冷"},
    seller="香港中联B", status="放货中", img_text=IMG_B300_4T, contract=CONTRACT_B300)
add("SP-20261105-003", _dt(11, 5), "香港现货", 2300, "CNY", 128, "香港", "B300",
    {"brand": "超微", "memory_spec": "4T", "network": "CX8", "cooling": "液冷"},
    seller="广州汇算C", status="放货中", img_text=IMG_B300_4T, contract=CONTRACT_B300)
add("SP-20261128-001", _dt(11, 28), "香港现货", 2400, "CNY", 128, "香港", "B300",
    {"brand": "超微", "memory_spec": "4T", "network": "CX8", "cooling": "液冷"},
    seller="某中介", status="未知", remark="疑似空单（上游已交易）", img_text=IMG_B300_4T, contract=CONTRACT_B300)

# ============ 其他品牌 B300（不同规格）============
add("SP-20261018-001", _dt(10, 18), "香港现货", 2150, "CNY", 64, "香港", "B300",
    {"brand": "戴尔", "memory_spec": "3T", "network": "CX7", "cooling": "风冷"},
    seller="戴尔渠道商", img_text="戴尔 B300\n3T\nCX7\n风冷\n64台")
add("SP-20261108-001", _dt(11, 8), "国内现货", 2050, "CNY", 32, "深圳", "B300",
    {"brand": "技嘉", "memory_spec": "4T", "network": "CX8", "cooling": "风冷"},
    seller="技嘉代理", status="暂停交易", img_text="技嘉 B300\n4T\nCX8\n风冷\n32台")
add("SP-20261115-001", _dt(11, 15), "香港现货", 1980, "CNY", 16, "香港", "B300",
    {"brand": "华硕", "memory_spec": "2T", "network": "CX7", "cooling": "液冷"},
    img_text="华硕 B300\n2T\nCX7\n液冷\n16台")
add("SP-20261120-001", _dt(11, 20), "境外其他地区现货", 315, "USD", 128, "新加坡", "B300",
    {"brand": "联想", "memory_spec": "4T", "network": "CX8", "cooling": "液冷"},
    remark="美元计价", img_text="联想 B300\n4T\nCX8\n液冷\n128台")

# ============ H200 整机（4 种整机状态）============
add("SP-20261025-001", _dt(10, 25), "香港现货", 1180, "CNY", 64, "香港", "H200",
    {"brand": "戴尔", "condition": "全新整机未拆"},
    img_text="戴尔 H200\n全新整机未拆", contract="主合同：戴尔 H200 整机 64台")
add("SP-20261102-001", _dt(11, 2), "香港现货", 1050, "CNY", 32, "香港", "H200",
    {"brand": "超微", "condition": "全新整机拆模组"},
    img_text="超微 H200\n全新整机拆模组")
add("SP-20261110-001", _dt(11, 10), "国内现货", 950, "CNY", 64, "深圳", "H200",
    {"brand": "联想", "condition": "入境后组装"},
    img_text="联想 H200\n入境后组装")
add("SP-20261118-001", _dt(11, 18), "国内现货", 880, "CNY", 32, "上海", "H200",
    {"brand": "华硕", "condition": "国内组装机"}, status="已交易",
    img_text="华硕 H200\n国内组装机")

# ============ 其他型号 ============
add("SP-20261030-001", _dt(10, 30), "香港现货", 1350, "CNY", 32, "香港", "B200",
    {"brand": "超微"}, img_text="超微 B200")
add("SP-20261112-001", _dt(11, 12), "香港现货", 15000, "CNY", 1, "香港", "GB300",
    None, remark="NVL72 机柜整柜", img_text="GB300 NVL72")
add("SP-20261122-001", _dt(11, 22), "香港现货", 9000, "CNY", 1, "香港", "GB200",
    None, status="暂停交易", remark="NVL72 机柜整柜", img_text="GB200 NVL72")
add("SP-20261125-001", _dt(11, 25), "香港现货", 45, "CNY", 100, "香港", "H200 SXM模组",
    None, remark="模组单价", img_text="H200 SXM 模组")

# ============ 同一天多货源（测试每日主/子层级）============
# 10-20：超微(主) + 华硕 + 联想
add("SP-20261020-003", _dt(10, 20, 15), "香港现货", 2210, "CNY", 64, "香港", "B300",
    {"brand": "华硕", "memory_spec": "2T", "network": "CX7", "cooling": "液冷"},
    seller="某货代", img_text="华硕 B300\n2T\nCX7\n液冷\n64台")
add("SP-20261020-004", _dt(10, 20, 16), "香港现货", 2220, "CNY", 32, "香港", "B300",
    {"brand": "联想", "memory_spec": "4T", "network": "CX8", "cooling": "液冷"},
    seller="某中介", img_text="联想 B300\n4T\nCX8\n液冷\n32台")
# 10-25：戴尔H200(主) + 超微H200 + 联想H200
add("SP-20261025-002", _dt(10, 25, 14), "香港现货", 1090, "CNY", 32, "香港", "H200",
    {"brand": "超微", "condition": "全新整机拆模组"},
    seller="某渠道", img_text="超微 H200\n拆模组")
add("SP-20261025-003", _dt(10, 25, 16), "香港现货", 1010, "CNY", 64, "香港", "H200",
    {"brand": "联想", "condition": "入境后组装"},
    seller="某中介", img_text="联想 H200\n入境后组装")
# 11-05：超微(主) + 技嘉 + 戴尔 + 联想
add("SP-20261105-004", _dt(11, 5, 14), "香港现货", 2310, "CNY", 32, "香港", "B300",
    {"brand": "技嘉", "memory_spec": "4T", "network": "CX8", "cooling": "风冷"},
    seller="某渠道", img_text="技嘉 B300\n4T\nCX8\n风冷\n32台")
add("SP-20261105-005", _dt(11, 5, 15), "国内现货", 2320, "CNY", 16, "香港", "B300",
    {"brand": "戴尔", "memory_spec": "3T", "network": "CX7", "cooling": "风冷"},
    seller="某中介", img_text="戴尔 B300\n3T\nCX7\n风冷\n16台")
add("SP-20261105-006", _dt(11, 5, 16), "香港现货", 2330, "CNY", 64, "香港", "B300",
    {"brand": "联想", "memory_spec": "4T", "network": "CX8", "cooling": "液冷"},
    seller="某货代", img_text="联想 B300\n4T\nCX8\n液冷\n64台")
# 11-12：GB300(主) + 戴尔B300 + 技嘉B300
add("SP-20261112-002", _dt(11, 12, 14), "香港现货", 2160, "CNY", 64, "香港", "B300",
    {"brand": "戴尔", "memory_spec": "3T", "network": "CX7", "cooling": "风冷"},
    seller="某渠道", img_text="戴尔 B300\n3T\nCX7\n风冷\n64台")
add("SP-20261112-003", _dt(11, 12, 16), "香港现货", 2070, "CNY", 32, "香港", "B300",
    {"brand": "技嘉", "memory_spec": "4T", "network": "CX8", "cooling": "风冷"},
    seller="某中介", img_text="技嘉 B300\n4T\nCX8\n风冷\n32台")
# 11-20：联想B300(主) + 华硕B300 + 超微B300
add("SP-20261120-002", _dt(11, 20, 14), "香港现货", 2000, "CNY", 16, "香港", "B300",
    {"brand": "华硕", "memory_spec": "2T", "network": "CX7", "cooling": "液冷"},
    seller="某渠道", img_text="华硕 B300\n2T\nCX7\n液冷\n16台")
add("SP-20261120-003", _dt(11, 20, 16), "香港现货", 2260, "CNY", 128, "香港", "B300",
    {"brand": "超微", "memory_spec": "4T", "network": "CX8", "cooling": "液冷"},
    seller="某货代", img_text="超微 B300\n4T\nCX8\n液冷\n128台")

db.commit()
n = db.query(SourceRecord).count()
print(f"已生成 {n} 条测试货源，event_time 均在 2026-11-30 之前")
db.close()
