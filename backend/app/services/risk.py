"""空单/风险预警：R1 同图复现、R2 已交易后再现、R5 货主漂移、R6 信息残缺。"""
from typing import Optional

from sqlalchemy.orm import Session

from ..models import ConfigSheet, ConfigSheetFile, SourceRecord, User
from . import images
from .matching import _cfg, _gpu_of


def _image_hashes(db: Session, source_id: str) -> list:
    files = (db.query(ConfigSheetFile).join(ConfigSheet)
             .filter(ConfigSheet.source_id == source_id, ConfigSheetFile.phash.isnot(None)).all())
    return [f.phash for f in files]


def compute_risks(db: Session, owner_id: Optional[str] = None) -> list:
    q = db.query(SourceRecord)
    if owner_id:
        q = q.filter(SourceRecord.owner_id == owner_id)
    sources = q.order_by(SourceRecord.event_time).all()
    owner_names = {u.id: u.username for u in db.query(User).all()}
    risks = []

    # R6 信息残缺
    for s in sources:
        missing = []
        if s.price is None:
            missing.append("价格")
        if s.quantity is None:
            missing.append("数量")
        if not s.config_type:
            missing.append("型号")
        if not s.seller_entity and not _cfg(s):
            missing.append("货主/配置")
        if len(missing) >= 2:
            risks.append({"source_id": s.id, "record_no": s.record_no, "type": "incomplete",
                          "reason": f"信息残缺：缺{'、'.join(missing)}", "severity": "low"})

    hashes = {s.id: _image_hashes(db, s.id) for s in sources}
    for i in range(len(sources)):
        a = sources[i]
        for j in range(i + 1, len(sources)):
            b = sources[j]
            ga, gb = _gpu_of(a), _gpu_of(b)
            if ga and gb and ga != gb:
                continue  # 型号不同，不可能是同一批

            # 图片指纹匹配（同图）
            img_match = any(images.hamming(ha, hb) <= 8 for ha in hashes[a.id] for hb in hashes[b.id])
            same_seller = bool(a.seller_entity and a.seller_entity == b.seller_entity)

            if img_match:
                if a.status == "已交易" and b.status != "已交易":
                    risks.append({"source_id": b.id, "record_no": b.record_no, "type": "resold_after_sold",
                                  "reason": f"已交易后再现：与已交易的 {a.record_no} 同配置单图", "severity": "high"})
                elif not same_seller and (a.seller_entity or b.seller_entity):
                    risks.append({"source_id": b.id, "record_no": b.record_no, "type": "same_image_multiple",
                                  "reason": f"同图复现：与 {a.record_no} 同图但货主不同", "severity": "medium"})

            # R5 货主漂移：同型号同品牌但货主不同
            if ga and not same_seller and a.seller_entity and b.seller_entity:
                ca, cb = _cfg(a), _cfg(b)
                if ca.get("brand") and ca.get("brand") == cb.get("brand"):
                    risks.append({"source_id": b.id, "record_no": b.record_no, "type": "owner_drift",
                                  "reason": f"货主漂移：同 {ga} {ca.get('brand')} 配置但货主不同", "severity": "medium"})

    # 附归属账户名
    for r in risks:
        r["owner_name"] = owner_names.get(r["source_id"])

    # 同 source 同 type 去重
    seen, deduped = set(), []
    for r in risks:
        key = (r["source_id"], r["type"])
        if key not in seen:
            seen.add(key)
            deduped.append(r)
    return deduped
