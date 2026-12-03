"""DanKS V3 Top10 权重推理适配器。

权重：`models/top10_selector_v3_online.pt`（kind=top10_online，
model_type=top10_selector_v12_calibrated_tactics1）。
推理沿用 DanKSPro.ProPolicy，动作 id 始终使用调用方合法动作下标。
"""

from __future__ import annotations

import math
import os
import threading
from pathlib import Path

from .models import ThinkingActionModel, ThinkingModel

MODEL_NAME = "danks-v3-top10"
ROOT = Path(__file__).resolve().parents[2]
DEFAULT_CHECKPOINT = ROOT / "models" / "top10_selector_v3_online.pt"

JOKER_RANKS = {"B": "BJ", "SB": "BJ", "R": "RJ", "HR": "RJ"}


def model_rank(value) -> str | None:
    if value is None:
        return None
    text = str(value).strip().upper().replace("10", "T")
    return JOKER_RANKS.get(text, text)


def action_cards(action) -> list[str]:
    cards = action[2] if len(action) > 2 else None
    return list(cards) if isinstance(cards, list) else []


def action_label(action) -> str:
    kind, rank, cards = action[0], action[1], action_cards(action)
    if kind == "PASS" or not cards:
        return "过"
    names = {
        "Single": "单张", "Pair": "对子", "Trips": "三张",
        "ThreeWithTwo": "三带二", "TwoTrips": "钢板", "ThreePair": "三连对",
        "Straight": "顺子", "StraightFlush": "同花顺",
        "Bomb": "炸弹", "FourKings": "王炸",
    }
    return f"{names.get(kind, kind)} {rank or ''} ({len(cards)}张)"


_shared_policy: DanksModelPolicy | None = None
_shared_lock = threading.Lock()


def get_model_policy() -> "DanksModelPolicy":
    """所有会话共享一个 ProPolicy，避免每开一局都重新加载权重。"""
    global _shared_policy
    if _shared_policy is None:
        with _shared_lock:
            if _shared_policy is None:
                _shared_policy = DanksModelPolicy()
    return _shared_policy


class DanksModelPolicy:
    """线程安全的 ProPolicy 包装；模型只在首次推理时加载。"""

    def __init__(self, checkpoint: str | Path | None = None):
        self.checkpoint = Path(checkpoint or os.getenv("DANKS_CHECKPOINT") or DEFAULT_CHECKPOINT)
        self.device = os.getenv("DANKS_DEVICE", "cpu")
        self._policy = None
        self._lock = threading.Lock()

    def _load(self):
        if self._policy is not None:
            return self._policy
        if not self.checkpoint.is_file():
            raise RuntimeError(f"掼蛋模型权重不存在：{self.checkpoint}")
        import torch
        from DanKSPro import ProPolicy

        torch.set_num_threads(max(1, int(os.getenv("DANKS_TORCH_THREADS", "1"))))
        payload = torch.load(self.checkpoint, map_location="cpu", weights_only=True)
        if payload.get("kind") != "top10_online":
            raise RuntimeError(f"权重类型不匹配：{payload.get('kind')!r}")
        self._policy = ProPolicy.from_checkpoints(
            self.checkpoint, device=self.device, trusted=False
        )
        return self._policy

    def _prepare(self, actions: list[list], ctx: dict):
        from DanKSPro.adapter import public_context, wire_actions

        normalized = wire_actions(actions)
        history = []
        for event in ctx.get("public_history") or []:
            if "curAction" in event:
                action = event["curAction"]
                pos = event.get("curPos", event.get("pos", -1))
                kind, rank, cards = action[0], action[1], action_cards(action)
            else:
                pos = event.get("pos", -1)
                kind, rank, cards = event.get("kind"), event.get("rank"), event.get("cards") or []
            history.append(dict(
                pos=int(pos),
                kind="PASS" if str(kind).upper() == "PASS" else kind,
                rank=model_rank(rank),
                cards=list(cards),
            ))

        observation = dict(
            seat=int(ctx.get("seat", 0)),
            public_counts=list(ctx.get("public_counts") or [27, 27, 27, 27]),
            rank=model_rank(ctx.get("current_rank", "2")) or "2",
            greater_pos=int(ctx.get("greater_pos", -1)),
            greater_action=ctx.get("greater_action") or None,
        )
        context, events = public_context(observation, history, normalized)
        return normalized, context, events

    def _decide(self, actions: list[list], ctx: dict, include_pass: bool):
        if not actions:
            raise ValueError("没有合法动作")
        from DanKSPro.adapter import policy_cards

        with self._lock:
            policy = self._load()
            normalized, context, events = self._prepare(actions, ctx)
            chosen, record = policy.act(
                policy_cards(list(ctx.get("hand") or [])),
                context,
                normalized,
                history=events,
                enhanced=False,
            )
        chosen = int(chosen)
        ids = [int(action.index) for action in normalized]
        if chosen not in ids or chosen >= len(actions):
            raise RuntimeError("模型返回了非法动作下标")
        return chosen, self._thinking(record, actions, chosen, ctx, include_pass)

    def _thinking(self, record, actions, chosen, ctx, include_pass) -> ThinkingModel:
        raw_logits = record.get("experience_logits")
        raw_slots = record.get("ordered_candidate_indices")
        raw_mask = record.get("mask")
        logits = list(raw_logits) if raw_logits is not None else []
        slots = list(raw_slots) if raw_slots is not None else []
        mask = list(raw_mask) if raw_mask is not None else []
        valid = [(int(slots[i]), float(logits[i])) for i in range(min(len(slots), len(logits)))
                 if i < len(mask) and mask[i] > 0 and 0 <= int(slots[i]) < len(actions)]
        if not valid:
            valid = [(chosen, 0.0)]
        valid.sort(key=lambda row: row[1], reverse=True)
        if not include_pass:
            valid = [row for row in valid if actions[row[0]][0] != "PASS"] or valid
        peak = max(score for _, score in valid)
        scored = [(index, math.exp(score - peak)) for index, score in valid[:6]]
        total = sum(weight for _, weight in scored) or 1.0
        top = [
            ThinkingActionModel(
                play=action_label(actions[index]),
                prob=round(weight / total, 4),
                regret=0.0,
                cards=action_cards(actions[index]),
            )
            for index, weight in scored
        ]
        return ThinkingModel(
            player_idx=int(ctx.get("seat", 0)),
            top_actions=top,
            chosen_play=action_label(actions[chosen]),
        )

    def choose(self, actions: list[list], ctx: dict) -> tuple[int, ThinkingModel]:
        return self._decide(actions, ctx, include_pass=True)

    def suggestions(self, actions: list[list], ctx: dict) -> ThinkingModel:
        return self._decide(actions, ctx, include_pass=False)[1]
