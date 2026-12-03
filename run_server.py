"""启动掼蛋后端服务。依赖优先从工程内 .pydeps 加载。"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / ".pydeps"))

import uvicorn  # noqa: E402

if __name__ == "__main__":
    uvicorn.run("src.api.app:app", host="127.0.0.1", port=8011, reload=False)
