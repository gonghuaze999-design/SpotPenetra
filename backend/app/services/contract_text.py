"""合同文本抽取：PDF/Word → 文本 + 抬头/当事人粗提取。"""
import logging
import re
from io import BytesIO

# 静默 pypdf 对非标准 PDF 的告警（纯文本兜底时会有噪音）
logging.getLogger("pypdf").setLevel(logging.CRITICAL)


def extract_text(data: bytes, filename: str = "") -> str:
    """从文件字节抽取文本；PDF/Word 用对应解析，失败或为空则按 UTF-8 兜底解码。"""
    name = (filename or "").lower()
    text = ""
    if name.endswith(".pdf"):
        try:
            from pypdf import PdfReader
            text = "\n".join((p.extract_text() or "") for p in PdfReader(BytesIO(data)).pages)
        except Exception:
            text = ""
    elif name.endswith(".docx"):
        try:
            import docx2txt
            text = docx2txt.process(BytesIO(data))
        except Exception:
            text = ""
    elif name.endswith(".doc"):
        text = _extract_doc(data)
    if not text.strip():
        text = data.decode("utf-8", errors="ignore")
    return (text or "").strip()


def _extract_doc(data: bytes) -> str:
    """提取 .doc 文本：macOS 用 textutil，Linux 用 antiword/catdoc。"""
    import os
    import subprocess
    import sys
    import tempfile

    tmp = tempfile.NamedTemporaryFile(suffix=".doc", delete=False)
    try:
        tmp.write(data)
        tmp.close()
        if sys.platform == "darwin":
            result = subprocess.run(["textutil", "-convert", "txt", "-stdout", tmp.name], capture_output=True, timeout=30)
            return result.stdout.decode("utf-8", errors="ignore")
        # Linux：先 antiword，再 catdoc
        for tool in (["antiword", tmp.name], ["catdoc", tmp.name]):
            try:
                result = subprocess.run(tool, capture_output=True, timeout=30)
                text = result.stdout.decode("utf-8", errors="ignore")
                if text.strip():
                    return text
            except Exception:
                continue
        return ""
    except Exception:
        return ""
    finally:
        try:
            os.unlink(tmp.name)
        except OSError:
            pass


_PARTY_RE = re.compile(r"(甲方|乙方|卖方|买方|供方|需方|抬头|公司名称|单位名称)[：:\s]*([^\s：:，,。；;（）()]{2,40})")


def extract_parties(text: str) -> list:
    """粗提取合同中的主体/抬头名称（甲方/乙方/卖方/买方等）。"""
    if not text:
        return []
    names = []
    for line in (text or "").splitlines():
        m = _PARTY_RE.search(line)
        if m and len(m.group(2)) >= 2:
            names.append(m.group(2).strip())
    seen, out = set(), []
    for n in names:
        if n not in seen:
            seen.add(n)
            out.append(n)
    return out[:10]
