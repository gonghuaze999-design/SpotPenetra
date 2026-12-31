"""Gemini 多模态解析客户端（走本地代理）+ 结构化输出 + 结果归一化。"""
import json
from typing import List, Optional

from google import genai
from google.genai import types

from ..core import config

_client: Optional[genai.Client] = None


def get_client() -> genai.Client:
    global _client
    if _client is None:
        if not config.GEMINI_API_KEY:
            raise RuntimeError("缺少 GEMINI_API_KEY，请在 .env 中配置")
        _client = genai.Client(api_key=config.GEMINI_API_KEY)
    return _client


# 结构化输出 schema：强制模型输出合法字段与枚举
PARSE_SCHEMA = types.Schema(
    type="OBJECT",
    properties={
        "trade_type": types.Schema(type="STRING", enum=["国内现货", "香港现货", "境外其他地区现货"]),
        "price": types.Schema(type="NUMBER", description="单价，单位万元/台。例如「2368万」输出 2368，不要乘 10000。"),
        "currency": types.Schema(type="STRING", enum=["CNY", "USD"]),
        "quantity": types.Schema(type="INTEGER"),
        "location": types.Schema(type="STRING"),
        "config_type": types.Schema(type="STRING", enum=["B300", "H200", "B200", "GB300", "GB200", "H200 SXM模组"]),
        "status": types.Schema(type="STRING", enum=["已交易", "暂停交易", "放货中", "未知"]),
        "seller_entity": types.Schema(type="STRING"),
        "trade_flow": types.Schema(type="STRING"),
        "config_params": types.Schema(type="OBJECT", properties={
            "brand": types.Schema(type="STRING", enum=["戴尔", "超微", "技嘉", "华硕", "联想", "英伟达"]),
            "memory_spec": types.Schema(type="STRING", enum=["2T", "3T", "4T"]),
            "network": types.Schema(type="STRING", enum=["CX7", "CX8"]),
            "cooling": types.Schema(type="STRING", enum=["液冷", "风冷"]),
            "condition": types.Schema(type="STRING", enum=["全新整机未拆", "全新整机拆模组", "上架拆机", "入境后组装", "国内组装机"]),
            "gpu_count": types.Schema(type="INTEGER"),
        }),
        "fields_confidence": types.Schema(type="OBJECT"),
    },
    required=["trade_type", "currency", "status"],
)


PARSE_PROMPT = """你是算力服务器现货信息抽取器。从给定图片与文本中抽取 B300/H200 等货源信息，按输出 schema 返回 JSON。

抽取口径：
- price：单位「万元/台」，只写数字。写「2368万」→ 2368；「$270万」→ 换算人民币并 currency=USD；无法判断则省略 price。
- trade_type：香港/港→"香港现货"；国内/境内/大陆→"国内现货"；其余→"境外其他地区现货"。
- status：已成交/已售→"已交易"；暂停→"暂停交易"；现货/在售/放货→"放货中"；无法判断→"未知"。
- config_type（型号类型，只取其一）：B300 / H200 / B200 / GB300 / GB200 / H200 SXM模组。
- config_params（配置细节，整机才抽，没有则省略）：
  - brand：厂商，戴尔(Dell)/超微(Supermicro)/技嘉(Gigabyte)/华硕(Asus)/联想(Lenovo)/英伟达(NVIDIA)。
  - memory_spec：B300 显存总容量，2T / 3T / 4T。
  - network：网卡，CX7 或 CX8。
  - cooling：液冷 或 风冷。
  - condition：H200 整机状态，全新整机未拆 / 全新整机拆模组 / 上架拆机 / 入境后组装 / 国内组装机。
- seller_entity：公司名或联系人。trade_flow：交易流程。fields_confidence：各字段 0-1 置信度。
"""


VALID_TRADE_TYPES = {"国内现货", "香港现货", "境外其他地区现货"}
VALID_STATUS = {"已交易", "暂停交易", "放货中", "未知"}
VALID_CURRENCY = {"CNY", "USD"}
VALID_CONFIG_TYPES = {"B300", "H200", "B200", "GB300", "GB200", "H200 SXM模组"}
VALID_BRAND = {"戴尔", "超微", "技嘉", "华硕", "联想", "英伟达"}
VALID_MEM = {"2T", "3T", "4T"}
VALID_NET = {"CX7", "CX8"}
VALID_COOL = {"液冷", "风冷"}
VALID_COND = {"全新整机未拆", "全新整机拆模组", "上架拆机", "入境后组装", "国内组装机"}


def _pick(text: str, valid: set, aliases: dict) -> Optional[str]:
    t = (text or "").strip()
    if t in valid:
        return t
    for key, value in aliases.items():
        if key in t:
            return value
    return None


def _norm_config_type(text: str) -> Optional[str]:
    t = (text or "").strip()
    if t in VALID_CONFIG_TYPES:
        return t
    u = t.upper()
    if "SXM" in u and ("模组" in t or "H200" in u):
        return "H200 SXM模组"
    if "GB300" in u or "GB 300" in u:
        return "GB300"
    if "GB200" in u:
        return "GB200"
    if "B300" in u:
        return "B300"
    if "B200" in u:
        return "B200"
    if "H200" in u:
        return "H200"
    return None


def _norm_config_params(cp) -> dict:
    if not isinstance(cp, dict):
        return {}
    out = {}
    out["brand"] = _pick(str(cp.get("brand") or ""), VALID_BRAND, {
        "dell": "戴尔", "戴尔": "戴尔",
        "supermicro": "超微", "超微": "超微", "超威": "超微",
        "gigabyte": "技嘉", "技嘉": "技嘉",
        "asus": "华硕", "华硕": "华硕",
        "lenovo": "联想", "联想": "联想",
        "nvidia": "英伟达", "英伟达": "英伟达", "NVIDIA": "英伟达",
    })
    out["memory_spec"] = _pick(str(cp.get("memory_spec") or ""), VALID_MEM, {})
    out["network"] = _pick(str(cp.get("network") or "").upper(), VALID_NET, {})
    out["cooling"] = _pick(str(cp.get("cooling") or ""), VALID_COOL, {"液": "液冷", "风": "风冷"})
    out["condition"] = _pick(str(cp.get("condition") or ""), VALID_COND, {
        "上架拆机": "上架拆机",
        "未拆": "全新整机未拆", "全新": "全新整机未拆",
        "拆模组": "全新整机拆模组", "拆机": "全新整机拆模组",
        "入境": "入境后组装", "组装": "国内组装机", "国内组装": "国内组装机",
    })
    if isinstance(cp.get("gpu_count"), int):
        out["gpu_count"] = cp["gpu_count"]
    return {k: v for k, v in out.items() if v}


def _normalize(result: dict) -> dict:
    result = result or {}

    result["trade_type"] = _pick(str(result.get("trade_type") or ""), VALID_TRADE_TYPES, {
        "香港": "香港现货", "国内": "国内现货", "境内": "国内现货", "大陆": "国内现货",
        "境外": "境外其他地区现货", "海外": "境外其他地区现货",
    })
    result["status"] = _pick(str(result.get("status") or ""), VALID_STATUS, {
        "available": "放货中", "spot": "放货中", "on_sale": "放货中",
        "sold": "已交易", "成交": "已交易", "已售": "已交易",
        "pause": "暂停交易", "暂停": "暂停交易",
        "现货": "放货中", "放货": "放货中", "在售": "放货中",
    })
    result["config_type"] = _norm_config_type(str(result.get("config_type") or ""))
    result["config_params"] = _norm_config_params(result.get("config_params"))

    cur = str(result.get("currency") or "")
    if cur in VALID_CURRENCY:
        result["currency"] = cur
    elif "$" in cur or "美元" in cur or "usd" in cur.lower():
        result["currency"] = "USD"
    else:
        result["currency"] = "CNY"

    price = result.get("price")
    if isinstance(price, (int, float)):
        if price > 100000:
            price = round(price / 10000, 2)
        result["price"] = price

    qty = result.get("quantity")
    if isinstance(qty, (int, float)):
        result["quantity"] = int(qty)
    elif isinstance(qty, str) and qty.strip().isdigit():
        result["quantity"] = int(qty.strip())
    else:
        result["quantity"] = None

    return result


def parse_source(images: List[tuple[bytes, str]], text: str = "") -> dict:
    client = get_client()

    parts: List[types.Part] = []
    for data, mime_type in images:
        parts.append(types.Part.from_bytes(data=data, mime_type=mime_type))
    if text and text.strip():
        parts.append(types.Part.from_text(text=text))

    if not parts:
        raise ValueError("请提供图片或文本")

    response = client.models.generate_content(
        model=config.GEMINI_MODEL,
        contents=types.Content(parts=parts),
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=PARSE_SCHEMA,
            temperature=0.0,
        ),
    )

    raw = (response.text or "").strip()
    if raw.startswith("```"):
        raw = raw.strip("`")
        if raw.lower().startswith("json"):
            raw = raw[4:]
        raw = raw.strip()

    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        return {"raw": raw, "parse_error": True}

    return _normalize(parsed)


# 聊天记录批量抽取：一次返回多个货源
CHAT_SCHEMA = types.Schema(
    type="ARRAY",
    items=types.Schema(type="OBJECT", properties={
        "trade_type": types.Schema(type="STRING", enum=["国内现货", "香港现货", "境外其他地区现货"]),
        "price": types.Schema(type="NUMBER", description="单价，万元/台"),
        "currency": types.Schema(type="STRING", enum=["CNY", "USD"]),
        "quantity": types.Schema(type="INTEGER"),
        "location": types.Schema(type="STRING"),
        "config_type": types.Schema(type="STRING", enum=["B300", "H200", "B200", "GB300", "GB200", "H200 SXM模组"]),
        "status": types.Schema(type="STRING", enum=["已交易", "暂停交易", "放货中", "未知"]),
        "seller_entity": types.Schema(type="STRING"),
        "trade_flow": types.Schema(type="STRING"),
        "config_params": types.Schema(type="OBJECT", properties={
            "brand": types.Schema(type="STRING", enum=["戴尔", "超微", "技嘉", "华硕", "联想", "英伟达"]),
            "memory_spec": types.Schema(type="STRING", enum=["2T", "3T", "4T"]),
            "network": types.Schema(type="STRING", enum=["CX7", "CX8"]),
            "cooling": types.Schema(type="STRING", enum=["液冷", "风冷"]),
            "condition": types.Schema(type="STRING", enum=["全新整机未拆", "全新整机拆模组", "上架拆机", "入境后组装", "国内组装机"]),
        }),
        "event_time": types.Schema(type="STRING", description="该消息日期 YYYY-MM-DD，没有则省略"),
    }),
)


CHAT_PROMPT = """你是算力服务器现货聊天记录解析器。从给定聊天记录里找出所有 B300/H200 等货源报价，输出一个 JSON 数组，每条是一个货源。忽略闲聊、寒暄、无关消息。

每条货源字段：trade_type、price(万元/台)、currency、quantity(台)、location、config_type(B300/H200/B200/GB300/GB200/H200 SXM模组)、config_params(brand/memory_spec/network/cooling/condition)、seller_entity(报货人/公司)、trade_flow、status、event_time(该消息日期 YYYY-MM-DD)。
没有实际货源信息的聊天记录，返回空数组 []。
"""


def parse_chat(text: str) -> list:
    """从聊天记录文本批量抽取货源信息，返回 list[dict]。"""
    client = get_client()
    response = client.models.generate_content(
        model=config.GEMINI_MODEL,
        contents=types.Content(parts=[types.Part.from_text(text=text)]),
        config=types.GenerateContentConfig(response_mime_type="application/json", response_schema=CHAT_SCHEMA, temperature=0.0),
    )
    raw = (response.text or "").strip()
    if raw.startswith("```"):
        raw = raw.strip("`")
        if raw.lower().startswith("json"):
            raw = raw[4:]
        raw = raw.strip()
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        return []
    if isinstance(parsed, list):
        return [_normalize(item) for item in parsed if isinstance(item, dict)]
    return []


# 营业执照识别 schema（二期买家管理）
LICENSE_SCHEMA = types.Schema(
    type="OBJECT",
    properties={
        "entity_name": types.Schema(type="STRING", description="企业主体名称（中英文均可，香港公司以证书上名称为准）"),
        "credit_code": types.Schema(type="STRING", description="统一社会信用代码（18位）或香港公司编号/商业登记证号码（CR/BR No.）"),
        "reg_capital": types.Schema(type="STRING", description="注册资本/股本，如「1000万元人民币」"),
        "reg_date": types.Schema(type="STRING", description="成立/注册日期，YYYY-MM-DD"),
        "address": types.Schema(type="STRING", description="注册地址/住所"),
        "legal_rep": types.Schema(type="STRING", description="法定代表人姓名或董事姓名"),
    },
)

LICENSE_PROMPT = """你是企业主体证件信息识别器。从用户提供的图片或 PDF 中识别企业主体信息，按输出 schema 返回 JSON。
支持证件类型：中国大陆营业执照、香港公司注册证明书（Certificate of Incorporation，即 CIS）、香港商业登记证（Business Registration Certificate）等。
口径：
- entity_name：企业主体名称，香港公司按证书上的正式名称（英文或中文）填写。
- credit_code：中国大陆填 18 位统一社会信用代码（数字+大写字母，注意区分 0/O、1/I、2/Z）；香港公司填公司编号（CR No.）或商业登记证号码（BR No.）。
- reg_capital：中国大陆填注册资本；香港公司若证书上无则留空。
- reg_date：成立/注册日期（Date of Incorporation），统一 YYYY-MM-DD。
- legal_rep：中国大陆填法定代表人；香港公司若证书上无则留空。
- 识别不清、多页中不一致或图中没有的字段，返回空字符串 ""，不要瞎编。
"""


def parse_license(images: List[tuple[bytes, str]]) -> dict:
    """识别营业执照，返回 {entity_name, credit_code, reg_capital, reg_date, address, legal_rep}。"""
    client = get_client()
    parts = [types.Part.from_bytes(data=data, mime_type=mime_type) for data, mime_type in images]
    response = client.models.generate_content(
        model=config.GEMINI_MODEL,
        contents=types.Content(parts=parts),
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=LICENSE_SCHEMA,
            temperature=0.0,
        ),
    )
    raw = (response.text or "").strip()
    if raw.startswith("```"):
        raw = raw.strip("`")
        if raw.lower().startswith("json"):
            raw = raw[4:]
        raw = raw.strip()
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        return {"parse_error": True, "raw": raw}
    if not isinstance(parsed, dict):
        return {"parse_error": True, "raw": raw}
    for key in ("entity_name", "credit_code", "reg_capital", "reg_date", "address", "legal_rep"):
        parsed.setdefault(key, "")
    return parsed
