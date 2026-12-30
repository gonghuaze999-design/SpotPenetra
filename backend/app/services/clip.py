"""CLIP 图像语义嵌入（CPU 推理，模型懒加载）。"""
import io
from typing import List, Optional

_model = None
_processor = None
MODEL_NAME = "openai/clip-vit-base-patch32"


def _load():
    global _model, _processor
    if _model is None:
        import torch
        from transformers import CLIPModel, CLIPProcessor
        # local_files_only：只用本地缓存，绝不现场下载（否则首次上传会阻塞在 600MB 下载上）
        _model = CLIPModel.from_pretrained(MODEL_NAME, local_files_only=True)
        _processor = CLIPProcessor.from_pretrained(MODEL_NAME, local_files_only=True)
        _model.eval()
    return _model, _processor


def embed_image(image_bytes: bytes) -> Optional[List[float]]:
    """返回 L2 归一化的 CLIP 图像向量；失败返回 None。"""
    try:
        import torch
        from PIL import Image
        model, processor = _load()
        img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        inputs = processor(images=img, return_tensors="pt")
        with torch.no_grad():
            feats = model.get_image_features(**inputs)
        feats = feats / feats.norm(dim=-1, keepdim=True)
        return feats[0].cpu().tolist()
    except Exception:
        return None


def cosine(a: List[float], b: List[float]) -> float:
    """归一化向量的余弦相似度（点积）。"""
    return sum(x * y for x, y in zip(a, b))
