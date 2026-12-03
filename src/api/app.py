from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from .models import ActionRequest, GameStartRequest, GameStateModel, ThinkingModel
from .model_policy import MODEL_NAME
from .session import SessionManager

app = FastAPI(title="掼蛋 AI 对战服务", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

sessions = SessionManager()
MODELS = [MODEL_NAME, "rule-smart", "rule-basic"]


@app.get("/api/models")
def get_models() -> list[str]:
    return MODELS


@app.post("/api/game/start", response_model=GameStateModel)
def start_game(request: GameStartRequest | None = None):
    model_name = request.model_name if request else None
    if model_name and model_name not in MODELS:
        raise HTTPException(status_code=400, detail="未知 AI 模型")
    return sessions.create(model_name).to_dto()


@app.get("/api/game/{game_id}/state", response_model=GameStateModel)
def get_state(game_id: str):
    try:
        return sessions.get(game_id).to_dto()
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/game/{game_id}/action", response_model=GameStateModel)
def player_action(game_id: str, request: ActionRequest):
    session = _get(game_id)
    try:
        return session.human_action(request.card_ids, request.action_index)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/game/{game_id}/suggest", response_model=ThinkingModel)
def suggest(game_id: str):
    session = _get(game_id)
    try:
        return session.suggest()
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/game/{game_id}/ai", response_model=GameStateModel)
def trigger_ai(game_id: str):
    session = _get(game_id)
    try:
        return session.auto_play()
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def _get(game_id: str):
    try:
        return sessions.get(game_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
