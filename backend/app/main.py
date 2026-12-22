"""FastAPI 应用入口。"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import models  # noqa: F401  注册模型到 Base.metadata
from .api.routes import router
from .api.routes_auth import router as auth_router
from .core.database import Base, SessionLocal, engine
from .services import auth

Base.metadata.create_all(bind=engine)

# 轻量迁移：开发期为已存在的表补列（不丢数据）
with engine.begin() as conn:
    cols = {row[1] for row in conn.exec_driver_sql("PRAGMA table_info(source_record)")}
    if "remark" not in cols:
        conn.exec_driver_sql("ALTER TABLE source_record ADD COLUMN remark TEXT")
    ccols = {row[1] for row in conn.exec_driver_sql("PRAGMA table_info(config_sheet_file)")}
    if "embedding" not in ccols:
        conn.exec_driver_sql("ALTER TABLE config_sheet_file ADD COLUMN embedding TEXT")

# 种子管理员账户 admin / mcfly1201
from .models import User  # noqa: E402
db = SessionLocal()
if not db.query(User).filter(User.username == "admin").first():
    db.add(User(username="admin", password_hash=auth.hash_password("mcfly1201"),
                phone="", role="admin", status="approved"))
    db.commit()
db.close()

app = FastAPI(title="SpotPenetra API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(router, prefix="/api")


@app.get("/api/health")
def health():
    return {"status": "ok"}
