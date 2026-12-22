"""FastAPI 应用入口。"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import models  # noqa: F401  注册模型到 Base.metadata
from .api.routes import router
from .core.database import Base, engine

Base.metadata.create_all(bind=engine)

# 轻量迁移：开发期为已存在的表补列（不丢数据）
with engine.begin() as conn:
    cols = {row[1] for row in conn.exec_driver_sql("PRAGMA table_info(source_record)")}
    if "remark" not in cols:
        conn.exec_driver_sql("ALTER TABLE source_record ADD COLUMN remark TEXT")

app = FastAPI(title="SpotPenetra API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router, prefix="/api")


@app.get("/api/health")
def health():
    return {"status": "ok"}
