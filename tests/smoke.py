"""端到端冒烟：用规则 AI 自动打完多局，验证引擎与 DTO 适配层。"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / ".pydeps"))

from src.api.session import GuandanSession  # noqa: E402


def run(seed_rounds: int = 3) -> None:
    for game_index in range(seed_rounds):
        session = GuandanSession()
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
            f"game {game_index + 1}: steps={steps} rounds={state.round} "
            f"winner={state.winner} order={state.finish_order} scores={state.scores}"
        )


if __name__ == "__main__":
    run()
