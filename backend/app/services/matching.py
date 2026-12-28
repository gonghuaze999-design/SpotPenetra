"""Penetra 匹配引擎：六维打分 + 证据稀疏中性化。

权重（PRD 10.1）：图片 0.40 / 合同 0.20 / 内容 0.15 / 交易 0.10 / 货主 0.10 / 时空 0.05。
中性化：某维度任一方缺证据即不计分，其权重按剩余维度等比重分配。
"""
import json
import re
from difflib import SequenceMatcher
from typing import Optional

from sqlalchemy.orm import Session

from ..models import ConfigSheet, ConfigSheetFile, ContractFile, ContractTemplate, SourceRecord, User
from . import images

WEIGHTS = {
    "image": 0.40,
    "contract": 0.20,
    "content": 0.15,
    "trade": 0.10,
    "owner": 0.10,
    "spatio": 0.05,
}


def _sim(a: str, b: str) -> float:
    if not a or not b:
        return 0.0
    return SequenceMatcher(None, a, b).ratio()


def _token_overlap(query: str, text: str) -> float:
    """词级命中率：query 里每个 token 是否出现在 text 中。"""
    if not query or not text:
        return 0.0
    tokens = [t for t in re.split(r"[\s,，。、/\\|]+", query) if len(t) >= 2]
    if not tokens:
        return 0.0
    return sum(1 for t in tokens if t in text) / len(tokens)


def _cfg(src: SourceRecord) -> dict:
    v = src.config_params
    if isinstance(v, str):
        try:
            return json.loads(v)
        except json.JSONDecodeError:
            return {}
    return v or {}


def _clip_cosine(ea: str, eb: str) -> float:
    try:
        a = json.loads(ea)
        b = json.loads(eb)
        return sum(x * y for x, y in zip(a, b))
    except Exception:
        return 0.0


def _clip_to_score(c: float) -> float:
    if c >= 0.92:
        return 1.0
    if c >= 0.85:
        return 0.8
    if c >= 0.75:
        return 0.55
    return 0.0


def _image_dim(db: Session, a_id: str, b_id: str) -> tuple:
    fa = (db.query(ConfigSheetFile).join(ConfigSheet)
          .filter(ConfigSheet.source_id == a_id).all())
    fb = (db.query(ConfigSheetFile).join(ConfigSheet)
          .filter(ConfigSheet.source_id == b_id).all())
    if not fa or not fb:
        return 0.0, False
    best = 0.0
    # 1) pHash 指纹
    pa = [f.phash for f in fa if f.phash]
    pb = [f.phash for f in fb if f.phash]
    if pa and pb:
        d = min(images.hamming(x, y) for x in pa for y in pb)
        best = max(best, images.hamming_to_score(d))
    # 2) CLIP 语义嵌入
    ea = [f.embedding for f in fa if f.embedding]
    eb = [f.embedding for f in fb if f.embedding]
    if ea and eb:
        c = max(_clip_cosine(x, y) for x in ea for y in eb)
        best = max(best, _clip_to_score(c))
    # 3) 文本匹配（PDF 配置单）
    ta = [f.ocr_text for f in fa if f.ocr_text]
    tb = [f.ocr_text for f in fb if f.ocr_text]
    if ta and tb:
        c = max(_sim(re.sub(r"\s+", "", x), re.sub(r"\s+", "", y)) for x in ta for y in tb)
        if c >= 0.6:
            best = max(best, c)
    return best, True


def _contract_dim(db: Session, a_id: str, b_id: str) -> tuple:
    fa = (db.query(ContractFile).join(ContractTemplate)
          .filter(ContractTemplate.source_id == a_id).all())
    fb = (db.query(ContractFile).join(ContractTemplate)
          .filter(ContractTemplate.source_id == b_id).all())
    if not fa or not fb:
        return 0.0, False
    hashes_a = {f.file_hash for f in fa if f.file_hash}
    hashes_b = {f.file_hash for f in fb if f.file_hash}
    if hashes_a & hashes_b:
        return 1.0, True
    best = 0.0
    for x in fa:
        for y in fb:
            if x.text_content and y.text_content:
                best = max(best, _sim(x.text_content, y.text_content))
    return best, True


_CONTENT_WEIGHTS = {
    "brand": 0.4,
    "memory_spec": 0.2,
    "network": 0.15,
    "cooling": 0.1,
    "condition": 0.15,
}


def _gpu_of(src: SourceRecord) -> Optional[str]:
    """型号统一取 config_type（B300/H200/B200/GB300/GB200/H200 SXM模组），兼容旧值「B300整机」。"""
    ct = (src.config_type or "").strip()
    if not ct:
        return None
    if "SXM" in ct and "模组" in ct:
        return "H200 SXM模组"
    for token in ("GB300", "GB200", "B300", "B200", "H200"):
        if token in ct:
            return token
    return ct


def _content_dim(a: SourceRecord, b: SourceRecord) -> tuple:
    ca, cb = _cfg(a), _cfg(b)
    if not ca or not cb:
        return 0.0, False
    total_w = 0.0
    hit_w = 0.0
    for k, w in _CONTENT_WEIGHTS.items():
        if k in ca and k in cb:
            total_w += w
            if str(ca[k]) == str(cb[k]):
                hit_w += w
    for k in (set(ca) | set(cb)) - set(_CONTENT_WEIGHTS):
        if k in ca and k in cb:
            total_w += 0.05
            if str(ca[k]) == str(cb[k]):
                hit_w += 0.05
    return (hit_w / total_w) if total_w > 0 else 0.0, total_w > 0


def _trade_dim(a: SourceRecord, b: SourceRecord) -> tuple:
    if a.price is None or b.price is None:
        return 0.0, False
    mx = max(a.price, b.price)
    if mx <= 0:
        return 0.0, False
    price_score = max(0.0, 1 - abs(a.price - b.price) / mx)
    score = price_score
    if a.quantity and b.quantity:
        qa, qb = a.quantity, b.quantity
        if qa == qb:
            score = 0.6 * price_score + 0.4
        elif qa > 0 and qb > 0 and max(qa, qb) % min(qa, qb) == 0:
            score = 0.6 * price_score + 0.25
        else:
            score = 0.7 * price_score
    if a.currency and b.currency and a.currency != b.currency:
        score *= 0.8
    return max(0.0, min(1.0, score)), True


def _owner_dim(a: SourceRecord, b: SourceRecord) -> tuple:
    if not a.seller_entity or not b.seller_entity:
        return 0.0, False
    return _sim(a.seller_entity, b.seller_entity), True


def _spatio_dim(a: SourceRecord, b: SourceRecord) -> tuple:
    delta = abs((a.event_time - b.event_time).total_seconds()) / 86400.0  # 天
    if delta <= 1:
        t = 1.0
    elif delta <= 3:
        t = 0.7
    elif delta <= 7:
        t = 0.4
    elif delta <= 30:
        t = 0.2
    else:
        t = 0.0
    score = t
    if a.location and b.location:
        score = (0.6 * t + 0.4) if a.location == b.location else (t * 0.6)
    return score, True


def compute_match(db: Session, a: SourceRecord, b: SourceRecord) -> tuple:
    dims = {
        "image": _image_dim(db, a.id, b.id),
        "contract": _contract_dim(db, a.id, b.id),
        "content": _content_dim(a, b),
        "trade": _trade_dim(a, b),
        "owner": _owner_dim(a, b),
        "spatio": _spatio_dim(a, b),
    }
    total_w = 0.0
    weighted = 0.0
    detail = {}
    for dim, w in WEIGHTS.items():
        score, present = dims[dim]
        detail[dim] = {"score": round(score, 3), "present": present}
        if present:
            total_w += w
            weighted += w * score
    overall = weighted / total_w if total_w > 0 else 0.0
    return round(overall, 3), detail


def penetra(db: Session, source_id: str, owner_id: Optional[str] = None) -> list:
    target = db.get(SourceRecord, source_id)
    if not target:
        raise ValueError("货源不存在")
    target_gpu = _gpu_of(target)
    q = (db.query(SourceRecord)
         .filter(SourceRecord.id != source_id,
                 SourceRecord.event_time <= target.event_time))
    if owner_id:
        q = q.filter(SourceRecord.owner_id == owner_id)
    candidates = q.all()
    owner_names = {u.id: u.username for u in db.query(User).all()}
    results = []
    for c in candidates:
        # GPU 型号硬门槛：型号不同不可能是同一批货，直接排除
        c_gpu = _gpu_of(c)
        if target_gpu and c_gpu and target_gpu != c_gpu:
            continue
        overall, detail = compute_match(db, target, c)
        if overall >= 0.55:
            results.append({
                "candidate_id": c.id,
                "record_no": c.record_no,
                "event_time": c.event_time.isoformat(),
                "overall": overall,
                "dimensions": detail,
                "trade_type": c.trade_type,
                "price": c.price,
                "quantity": c.quantity,
                "status": c.status,
                "owner_name": owner_names.get(c.owner_id),
            })
    results.sort(key=lambda r: -r["overall"])
    return results


def _finder_match(db: Session, virtual, q_hash, raw_query: str, src: SourceRecord) -> tuple:
    dims = {
        "image": (0.0, False),
        "contract": (0.0, False),
        "content": _content_dim(virtual, src),
        "trade": _trade_dim(virtual, src),
        "owner": _owner_dim(virtual, src),
        "spatio": (0.0, False),
    }
    # 图片反查：query 图与历史配置单图哈希比对
    if q_hash:
        files = (db.query(ConfigSheetFile).join(ConfigSheet)
                 .filter(ConfigSheet.source_id == src.id, ConfigSheetFile.phash.isnot(None)).all())
        if files:
            d = min(images.hamming(q_hash, f.phash) for f in files)
            dims["image"] = (images.hamming_to_score(d), True)
    # 关键词兜底：原始 query 与货源文本全貌做词级匹配（比单字段更稳）
    if raw_query:
        blob = " ".join(filter(None, [
            src.seller_entity, src.location, src.config_type, src.trade_type,
            src.status, str(src.config_params or ""),
        ]))
        kw = _token_overlap(raw_query, blob)
        if kw > 0:
            best, present = dims["owner"]
            dims["owner"] = (max(best, kw), True)

    total_w = 0.0
    weighted = 0.0
    detail = {}
    for dim, w in WEIGHTS.items():
        score, present = dims[dim]
        detail[dim] = {"score": round(score, 3), "present": present}
        if present:
            total_w += w
            weighted += w * score
    overall = weighted / total_w if total_w > 0 else 0.0
    return round(overall, 3), detail


def finder(db: Session, query_text: str = "", image_bytes=None, owner_id: Optional[str] = None) -> list:
    """全局反查：以图/公司名/参数为输入，对全库做相似度匹配。"""
    from types import SimpleNamespace

    from . import gemini_client

    virtual = SimpleNamespace(
        id=None, event_time=None, price=None, currency=None, quantity=None,
        location=None, config_params=None, seller_entity=None, trade_type=None,
    )
    parsed = {}
    if image_bytes or (query_text and query_text.strip()):
        try:
            imgs = [(image_bytes, "image/png")] if image_bytes else []
            parsed = gemini_client.parse_source(imgs, query_text or "")
        except Exception:
            parsed = {}
    virtual.price = parsed.get("price")
    virtual.currency = parsed.get("currency")
    virtual.quantity = parsed.get("quantity")
    virtual.location = parsed.get("location")
    virtual.seller_entity = parsed.get("seller_entity")
    cp = parsed.get("config_params")
    virtual.config_params = json.dumps(cp, ensure_ascii=False) if cp else None

    q_hash = images.dhash(image_bytes) if image_bytes else None
    raw_query = (query_text or "").strip()

    q = db.query(SourceRecord)
    if owner_id:
        q = q.filter(SourceRecord.owner_id == owner_id)
    sources = q.all()
    owner_names = {u.id: u.username for u in db.query(User).all()}
    results = []
    for s in sources:
        overall, detail = _finder_match(db, virtual, q_hash, raw_query, s)
        if overall >= 0.3:
            results.append({
                "candidate_id": s.id,
                "record_no": s.record_no,
                "event_time": s.event_time.isoformat(),
                "overall": overall,
                "dimensions": detail,
                "trade_type": s.trade_type,
                "price": s.price,
                "quantity": s.quantity,
                "location": s.location,
                "seller_entity": s.seller_entity,
                "status": s.status,
                "owner_name": owner_names.get(s.owner_id),
            })
    results.sort(key=lambda r: -r["overall"])
    return results
