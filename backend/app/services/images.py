"""图片指纹：dHash / aHash（仅依赖 Pillow，避免 numpy/scipy 编译问题）。"""
import io

from PIL import Image


def _grayscale(img_bytes: bytes, size: tuple) -> list:
    img = Image.open(io.BytesIO(img_bytes)).convert("L").resize(size, Image.LANCZOS)
    return list(img.getdata())


def dhash(img_bytes: bytes, hash_size: int = 8) -> str:
    """差异哈希：8×8 相邻像素左右比较 → 64-bit hex，对缩放/压缩鲁棒。"""
    width, height = hash_size + 1, hash_size
    pixels = _grayscale(img_bytes, (width, height))
    bits = 0
    idx = 0
    for row in range(height):
        for col in range(hash_size):
            if pixels[row * width + col] > pixels[row * width + col + 1]:
                bits |= 1 << idx
            idx += 1
    return f"{bits:016x}"


def ahash(img_bytes: bytes, hash_size: int = 8) -> str:
    """平均哈希：8×8 与均值比较 → 64-bit hex。"""
    pixels = _grayscale(img_bytes, (hash_size, hash_size))
    avg = sum(pixels) / len(pixels)
    bits = 0
    for i, p in enumerate(pixels):
        if p > avg:
            bits |= 1 << i
    return f"{bits:016x}"


def hamming(hex_a: str, hex_b: str) -> int:
    return bin(int(hex_a, 16) ^ int(hex_b, 16)).count("1")


def hamming_to_score(distance: int) -> float:
    """汉明距离 → 0-1 图片相似度（阈值见 PRD 10.2）。"""
    if distance <= 8:
        return 1.0
    if distance <= 16:
        return 0.8
    if distance <= 24:
        return 0.5
    return 0.0
