"""API 路由：解析、货源 CRUD、穿透、反查。"""
import hashlib
import json
import shutil
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from ..core import config
from ..core.database import get_db
from ..models import (
    ConfigSheet,
    ConfigSheetFile,
    ContractFile,
    ContractTemplate,
    EditLog,
    Link,
    SourceRecord,
)
from ..schemas.schemas import LinkCreate, ParseOut, SourceCreate, SourceOut, SourceUpdate
from ..services import auth, clip, contract_text, gemini_client, images, matching, risk

router = APIRouter(dependencies=[Depends(auth.get_current_user)])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _gen_record_no(db: Session) -> str:
    """生成货源编号 SP-YYYYMMDD-NNN。"""
    today = _utcnow().strftime("%Y%m%d")
    prefix = f"SP-{today}-"
    count = db.query(SourceRecord).filter(SourceRecord.record_no.like(f"{prefix}%")).count()
    return f"{prefix}{count + 1:03d}"


def _save_media(source_id: str, filename: str, data: bytes) -> str:
    """保存文件到 media/{source_id}/，返回相对路径。"""
    safe_name = Path(filename).name
    rel = f"{source_id}/{uuid.uuid4().hex}_{safe_name}"
    target = config.MEDIA_DIR / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    return rel


def _display_name(path: str) -> str:
    """从存储路径提取原始文件名（去掉 uuid 前缀）。"""
    name = (path or "").split("/")[-1]
    if "_" in name and len(name.split("_", 1)[0]) == 32:
        return name.split("_", 1)[1]
    return name


def _mime_of(filename: str) -> str:
    lower = (filename or "").lower()
    if lower.endswith((".png",)):
        return "image/png"
    if lower.endswith((".jpg", ".jpeg")):
        return "image/jpeg"
    if lower.endswith((".webp",)):
        return "image/webp"
    if lower.endswith((".pdf",)):
        return "application/pdf"
    return "image/png"


@router.post("/parse", response_model=ParseOut)
async def parse(
    files: List[UploadFile] = File(default=[]),
    text: str = Form(default=""),
):
    """一键解析：图片 + 文本 → Gemini → 结构化货源字段。"""
    images = []
    for f in files:
        data = await f.read()
        mime = _mime_of(f.filename or "")
        images.append((data, mime))

    result = gemini_client.parse_source(images, text)
    return ParseOut(**result) if not result.get("parse_error") else ParseOut(raw=result)


@router.post("/sources", response_model=SourceOut)
def create_source(payload: SourceCreate, db: Session = Depends(get_db)):
    rec = SourceRecord(
        record_no=_gen_record_no(db),
        event_time=payload.event_time or _utcnow(),
        trade_type=payload.trade_type,
        price=payload.price,
        currency=payload.currency,
        quantity=payload.quantity,
        location=payload.location,
        config_type=payload.config_type,
        config_params=json.dumps(payload.config_params, ensure_ascii=False) if payload.config_params else None,
        seller_entity=payload.seller_entity,
        trade_flow=payload.trade_flow,
        remark=payload.remark,
        status=payload.status,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return rec


@router.get("/sources", response_model=List[SourceOut])
def list_sources(
    start: Optional[str] = None,
    end: Optional[str] = None,
    status: Optional[str] = None,
    db: Session = Depends(get_db),
):
    q = db.query(SourceRecord)
    if start:
        q = q.filter(SourceRecord.event_time >= datetime.fromisoformat(start))
    if end:
        q = q.filter(SourceRecord.event_time <= datetime.fromisoformat(end))
    if status:
        q = q.filter(SourceRecord.status == status)
    return q.order_by(SourceRecord.event_time).all()


def _source_or_404(db: Session, source_id: str) -> SourceRecord:
    rec = db.get(SourceRecord, source_id)
    if not rec:
        raise HTTPException(status_code=404, detail="货源不存在")
    return rec


@router.get("/sources/{source_id}", response_model=SourceOut)
def get_source(source_id: str, db: Session = Depends(get_db)):
    return _source_or_404(db, source_id)


@router.patch("/sources/{source_id}", response_model=SourceOut)
def update_source(source_id: str, payload: SourceUpdate, db: Session = Depends(get_db)):
    rec = _source_or_404(db, source_id)
    updates = payload.model_dump(exclude_unset=True)
    note = updates.pop("note", None)

    for field, new_value in updates.items():
        old_value = getattr(rec, field)
        if field == "config_params" and new_value is not None:
            new_value = json.dumps(new_value, ensure_ascii=False)
            old_value = json.loads(old_value) if old_value else None
        if str(old_value) != str(new_value):
            db.add(EditLog(
                source_id=source_id,
                field=field,
                old_value=json.dumps(old_value, ensure_ascii=False, default=str) if old_value is not None else None,
                new_value=json.dumps(new_value, ensure_ascii=False, default=str) if new_value is not None else None,
                note=note,
            ))
            setattr(rec, field, new_value)

    db.commit()
    db.refresh(rec)
    return rec


@router.delete("/sources/{source_id}")
def delete_source(source_id: str, db: Session = Depends(get_db)):
    """删除货源（级联删配置单/合同/原始素材/编辑日志，清理关联关系与媒体文件）。"""
    rec = _source_or_404(db, source_id)
    db.query(Link).filter((Link.source_a_id == source_id) | (Link.source_b_id == source_id)).delete()
    db.delete(rec)
    db.commit()
    shutil.rmtree(config.MEDIA_DIR / source_id, ignore_errors=True)
    return {"ok": True}


@router.get("/sources/{source_id}/config-sheets")
def get_config_sheets(source_id: str, db: Session = Depends(get_db)):
    """货源配置单文件列表（图片/PDF）。"""
    _source_or_404(db, source_id)
    sheets = db.query(ConfigSheet).filter(ConfigSheet.source_id == source_id).all()
    result = []
    for sheet in sheets:
        for f in sheet.files:
            result.append({"id": f.id, "name": _display_name(f.path), "kind": "pdf" if f.ocr_text else "image"})
    return result


@router.delete("/config-sheet-files/{file_id}")
def delete_config_sheet_file(file_id: str, db: Session = Depends(get_db)):
    f = db.get(ConfigSheetFile, file_id)
    if not f:
        raise HTTPException(404, "文件不存在")
    sheet_id = f.config_sheet_id
    path = config.MEDIA_DIR / f.path
    db.delete(f)
    db.flush()
    sheet = db.get(ConfigSheet, sheet_id)
    if sheet and not sheet.files:
        db.delete(sheet)
    db.commit()
    if path.exists():
        path.unlink()
    return {"ok": True}


@router.delete("/contract-files/{file_id}")
def delete_contract_file(file_id: str, db: Session = Depends(get_db)):
    f = db.get(ContractFile, file_id)
    if not f:
        raise HTTPException(404, "文件不存在")
    cid = f.contract_id
    path = config.MEDIA_DIR / f.path
    db.delete(f)
    db.flush()
    tpl = db.get(ContractTemplate, cid)
    if tpl and not tpl.files:
        db.delete(tpl)
    db.commit()
    if path.exists():
        path.unlink()
    return {"ok": True}


@router.get("/files/{file_id}/content")
def get_file_content(file_id: str, db: Session = Depends(get_db)):
    """按文件 id 返回附件内容（图片/PDF/合同）。"""
    f = db.get(ConfigSheetFile, file_id) or db.get(ContractFile, file_id)
    if not f:
        raise HTTPException(404, "文件不存在")
    path = config.MEDIA_DIR / f.path
    if not path.exists():
        raise HTTPException(404, "文件已丢失")
    return FileResponse(path)


@router.get("/files/{file_id}/text")
def get_file_text(file_id: str, db: Session = Depends(get_db)):
    """提取附件文本（docx/pdf/txt 预览用）。"""
    f = db.get(ConfigSheetFile, file_id) or db.get(ContractFile, file_id)
    if not f:
        raise HTTPException(404, "文件不存在")
    path = config.MEDIA_DIR / f.path
    if not path.exists():
        raise HTTPException(404, "文件已丢失")
    text = contract_text.extract_text(path.read_bytes(), path.name)
    return {"text": text or ""}


@router.post("/sources/{source_id}/config-sheets")
async def upload_config_sheets(source_id: str, files: List[UploadFile] = File(...), db: Session = Depends(get_db)):
    """上传配置单图片，落盘并计算 dHash/aHash 指纹。"""
    _source_or_404(db, source_id)
    sheet = ConfigSheet(id=uuid.uuid4().hex, source_id=source_id, kind="image")
    db.add(sheet)
    for f in files:
        data = await f.read()
        rel = _save_media(source_id, f.filename or "image", data)
        if (f.filename or "").lower().endswith(".pdf"):
            text = contract_text.extract_text(data, f.filename or "")
            db.add(ConfigSheetFile(id=uuid.uuid4().hex, config_sheet_id=sheet.id, path=rel, ocr_text=text or None))
        else:
            emb = clip.embed_image(data)
            db.add(ConfigSheetFile(
                id=uuid.uuid4().hex,
                config_sheet_id=sheet.id,
                path=rel,
                phash=images.dhash(data),
                dhash=images.ahash(data),
                embedding=json.dumps(emb) if emb else None,
            ))
    db.commit()
    return {"ok": True, "config_sheet_id": sheet.id, "files": len(files)}


@router.get("/sources/{source_id}/contracts")
def get_contracts(source_id: str, db: Session = Depends(get_db)):
    """货源的合同模版列表（类型 + 附件）。"""
    _source_or_404(db, source_id)
    contracts = db.query(ContractTemplate).filter(ContractTemplate.source_id == source_id).all()
    return [
        {"id": c.id, "type": c.type,
         "files": [{"id": f.id, "name": _display_name(f.path)} for f in c.files]}
        for c in contracts
    ]


@router.post("/sources/{source_id}/contracts")
async def upload_contracts(
    source_id: str,
    contract_type: str = Form(...),
    files: List[UploadFile] = File(...),
    db: Session = Depends(get_db),
):
    """上传合同模版附件（主合同/居间服务合同），落盘并计算文件指纹。"""
    _source_or_404(db, source_id)
    tpl = ContractTemplate(id=uuid.uuid4().hex, source_id=source_id, type=contract_type)
    db.add(tpl)
    for f in files:
        data = await f.read()
        rel = _save_media(source_id, f.filename or "contract", data)
        text = contract_text.extract_text(data, f.filename or "")
        parties = contract_text.extract_parties(text)
        db.add(ContractFile(
            id=uuid.uuid4().hex,
            contract_id=tpl.id,
            path=rel,
            file_hash=hashlib.sha256(data).hexdigest(),
            text_content=text or None,
            party_names=json.dumps(parties, ensure_ascii=False) if parties else None,
        ))
    db.commit()
    return {"ok": True, "contract_id": tpl.id, "files": len(files)}


@router.post("/sources/{source_id}/penetra")
def penetra(source_id: str, db: Session = Depends(get_db)):
    """对新货源之前的历史货源做六维相似度穿透。"""
    _source_or_404(db, source_id)
    results = matching.penetra(db, source_id)
    rec = db.get(SourceRecord, source_id)
    rec.scan_state = "done"
    db.commit()
    return results


@router.post("/import-chat")
async def import_chat(file: UploadFile = File(...)):
    """批量导入聊天记录：解析文本 → Gemini 抽取多条货源。"""
    data = await file.read()
    text = data.decode("utf-8", errors="ignore")
    if "<" in text[:200]:  # 简单去 HTML 标签
        import re as _re
        text = _re.sub(r"<[^>]+>", " ", text)
    return gemini_client.parse_chat(text)


@router.get("/risks")
def list_risks(db: Session = Depends(get_db)):
    """空单/风险预警列表（R1/R2/R5/R6）。"""
    return risk.compute_risks(db)


@router.get("/links")
def list_links(db: Session = Depends(get_db)):
    """已确认的关联关系（血缘连线用）。"""
    links = db.query(Link).filter(Link.status == "confirmed").all()
    result = []
    for l in links:
        dims = None
        try:
            dims = json.loads(l.dimension_scores) if l.dimension_scores else None
        except json.JSONDecodeError:
            dims = None
        result.append({"id": l.id, "source_a_id": l.source_a_id, "source_b_id": l.source_b_id,
                       "type": l.type, "confidence": l.confidence, "dimension_scores": dims})
    return result


@router.post("/links")
def create_link(payload: LinkCreate, db: Session = Depends(get_db)):
    """确认一条关联关系（Penetra 候选 → 用户确认）。"""
    _source_or_404(db, payload.source_a_id)
    _source_or_404(db, payload.source_b_id)
    link = Link(
        id=uuid.uuid4().hex,
        source_a_id=payload.source_a_id,
        source_b_id=payload.source_b_id,
        type=payload.type,
        confidence=payload.confidence,
        status="confirmed",
        confirmed_at=_utcnow(),
    )
    db.add(link)
    db.commit()
    return {"ok": True, "id": link.id}


@router.delete("/links/{link_id}")
def delete_link(link_id: str, db: Session = Depends(get_db)):
    """撤回一条已确认的关联关系。"""
    link = db.get(Link, link_id)
    if not link:
        raise HTTPException(status_code=404, detail="关联不存在")
    db.delete(link)
    db.commit()
    return {"ok": True}


@router.post("/finder")
async def finder(
    query: str = Form(default=""),
    image: Optional[UploadFile] = File(default=None),
    db: Session = Depends(get_db),
):
    """全局反查：一张图 / 公司名 / 参数 → 历史货源匹配度排序。"""
    image_bytes = await image.read() if image else None
    return matching.finder(db, query_text=query, image_bytes=image_bytes)
