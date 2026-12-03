"""端到端冒烟：自动打完整局，验证引擎与 DTO 适配层。

用法：
    python tests/smoke.py                    # 规则 AI，快速
    python tests/smoke.py danks-v3-top10 1   # 真实权重，单局
"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / ".pydeps"))

from src.api.session import GuandanSession  # noqa: E402


def run(model_name: str, rounds: int) -> None:
    for game_index in range(rounds):
        session = GuandanSession(model_name)
        steps = 0
        while not session.to_dto().is_over and steps < 5000:
            if session.table.state.current_pos == 0:
                session.auto_play()
            else:
                session._advance_ai()
            steps += 1
        state = session.to_dto()
        assert state.is_over, f"第 {game_index + 1} 局未能正常结束"
        print(
            f"game {game_index + 1}: model={model_name} steps={steps} "
            f"rounds={state.round} winner={state.winner} order={state.finish_order}"
        )


if __name__ == "__main__":
    run(sys.argv[1] if len(sys.argv) > 1 else "rule-smart",
        int(sys.argv[2]) if len(sys.argv) > 2 else 3)
