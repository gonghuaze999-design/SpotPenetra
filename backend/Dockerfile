FROM python:3.10-slim

WORKDIR /app

# .doc 文本提取工具（Linux 无 textutil）
RUN apt-get update && apt-get install -y --no-install-recommends \
    antiword catdoc \
    && rm -rf /var/lib/apt/lists/*

# 先装 CPU 版 torch（Linux 默认 pip 会拉巨大的 CUDA 版）；双索引：CPU 索引取 torch，PyPI 取依赖
RUN pip install --no-cache-dir torch==2.2.2 \
    --index-url https://download.pytorch.org/whl/cpu \
    --extra-index-url https://pypi.org/simple

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

ENV PYTHONUNBUFFERED=1
EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
