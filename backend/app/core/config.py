"""应用配置：环境变量加载、代理、路径。"""
import os
from pathlib import Path

from dotenv import load_dotenv

CORE_DIR = Path(__file__).resolve().parent        # backend/app/core
APP_DIR = CORE_DIR.parent                          # backend/app
BACKEND_DIR = APP_DIR.parent                       # backend
PROJECT_ROOT = BACKEND_DIR.parent                  # SpotPenetra

# 加载项目根目录 .env（密钥不提交，见 .gitignore）
load_dotenv(PROJECT_ROOT / ".env")

# 本机访问 Google 必须走本地 VPN 代理（直连被墙）
PROXY = os.getenv("HTTPS_PROXY", "http://127.0.0.1:9567")
if PROXY:
    os.environ.setdefault("HTTPS_PROXY", PROXY)
    os.environ.setdefault("HTTP_PROXY", PROXY)

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

DATA_DIR = BACKEND_DIR / "data"
MEDIA_DIR = DATA_DIR / "media"
DATABASE_URL = f"sqlite:///{DATA_DIR / 'spotpenetra.db'}"

# 确保数据目录存在
DATA_DIR.mkdir(parents=True, exist_ok=True)
MEDIA_DIR.mkdir(parents=True, exist_ok=True)
