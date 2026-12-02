import os
from contextlib import asynccontextmanager

import chess
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from .engine import Maia3Policy, PositionError, Query

MAX_POSITIONS = 64

state: dict[str, Maia3Policy] = {}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    state["policy"] = Maia3Policy(
        os.environ.get("MAIA3_MODEL", "maia3-5m"), int(os.environ.get("MAIA3_THREADS", "1"))
    )
    yield
    state.clear()


app = FastAPI(title="Sparring Maia-3", lifespan=lifespan)


class Position(BaseModel):
    fen: str = chess.STARTING_FEN
    moves: list[str] = Field(default_factory=list, max_length=1000)
    elo_self: int = Field(ge=0, le=5000)
    elo_oppo: int = Field(ge=0, le=5000)
    wdl_for: list[str] = Field(default_factory=list, max_length=256)


class PolicyRequest(BaseModel):
    positions: list[Position] = Field(min_length=1, max_length=MAX_POSITIONS)


class PositionPolicy(BaseModel):
    moves: dict[str, float]
    wdl: tuple[int, int, int]
    after: dict[str, tuple[int, int, int]]


class PolicyResponse(BaseModel):
    model: str
    positions: list[PositionPolicy]


@app.get("/health")
def health():
    return {"status": "ok", "model": state["policy"].model_name}


# A plain def runs in the thread pool, so inference does not block the event loop.
@app.post("/policy", response_model=PolicyResponse)
def policy(request: PolicyRequest):
    engine = state["policy"]
    try:
        results = engine.evaluate([Query(**p.model_dump()) for p in request.positions])
    except PositionError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {
        "model": engine.model_name,
        "positions": [{"moves": r.moves, "wdl": r.wdl, "after": r.after} for r in results],
    }
