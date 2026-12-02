import threading
from collections import deque
from dataclasses import dataclass, field

import chess
import torch
from maia3.dataset import get_legal_moves_mask, tokenize_board
from maia3.uci import Maia3UCIEngine, invert_wdl, parse_args, wdl_from_value_logits
from maia3.utils import mirror_move


class PositionError(ValueError):
    pass


@dataclass
class Query:
    fen: str
    moves: list[str]
    elo_self: int
    elo_oppo: int
    wdl_for: list[str] = field(default_factory=list)


@dataclass
class Result:
    moves: dict[str, float]
    wdl: tuple[int, int, int]
    after: dict[str, tuple[int, int, int]]


@dataclass
class _Prepared:
    query: Query
    board: chess.Board
    history: deque
    after: list[chess.Move]


class Maia3Policy:
    """Batched Maia-3 inference on top of the package's UCI engine (model, tokens, move index)."""

    def __init__(self, model: str, threads: int):
        torch.set_num_threads(threads)
        cfg = parse_args(["--model", model, "--device", "cpu", "--no-use-amp", "--use-uci-history"])
        self.engine = Maia3UCIEngine(cfg)
        self.engine.ensure_model_loaded()
        self.model_name = model
        self._lock = threading.Lock()

    def _prepare(self, query: Query) -> _Prepared:
        try:
            board = chess.Board(query.fen)
        except ValueError as exc:
            raise PositionError(f"bad fen: {exc}") from exc
        history = deque([tokenize_board(board)], maxlen=self.engine.cfg.history)
        for uci in query.moves:
            move = _legal(board, uci)
            if move is None:
                raise PositionError(f"illegal move {uci}")
            board.push(move)
            history.append(tokenize_board(board))
        after = []
        for uci in query.wdl_for:
            move = _legal(board, uci)
            if move is None:
                raise PositionError(f"illegal move {uci}")
            after.append(move)
        return _Prepared(query, board, history, after)

    def _forward(self, histories, self_elos, oppo_elos):
        tokens = torch.stack([self.engine._tokens_from_history(h) for h in histories])
        with self._lock, torch.inference_mode():
            logits_move, logits_value, _ = self.engine.model(
                tokens,
                torch.tensor(self_elos, dtype=torch.long),
                torch.tensor(oppo_elos, dtype=torch.long),
            )
        return logits_move.float(), logits_value.float()

    def evaluate(self, queries: list[Query]) -> list[Result]:
        prepared = []
        for n, query in enumerate(queries):
            try:
                prepared.append(self._prepare(query))
            except PositionError as exc:
                raise PositionError(f"position {n}: {exc}") from exc
        results: list[Result | None] = [None] * len(prepared)

        live = []
        for i, p in enumerate(prepared):
            if p.board.is_checkmate():
                results[i] = Result({}, (0, 0, 1000), {})
            elif not any(p.board.legal_moves):
                results[i] = Result({}, (0, 1000, 0), {})
            else:
                live.append(i)
        if not live:
            return results

        logits_move, logits_value = self._forward(
            [prepared[i].history for i in live],
            [prepared[i].query.elo_self for i in live],
            [prepared[i].query.elo_oppo for i in live],
        )
        for row, i in enumerate(live):
            results[i] = Result(
                self._policy(prepared[i].board, logits_move[row]),
                wdl_from_value_logits(logits_value[row]),
                {},
            )

        # The position after a move is seen by the other side, so its ratings swap and its WDL is inverted.
        after = [(i, move) for i in live for move in prepared[i].after]
        if after:
            histories = []
            for i, move in after:
                history = deque(prepared[i].history, maxlen=self.engine.cfg.history)
                board = prepared[i].board.copy(stack=False)
                board.push(move)
                history.append(tokenize_board(board))
                histories.append(history)
            _, values = self._forward(
                histories,
                [prepared[i].query.elo_oppo for i, _ in after],
                [prepared[i].query.elo_self for i, _ in after],
            )
            for (i, move), value in zip(after, values):
                results[i].after[move.uci()] = invert_wdl(wdl_from_value_logits(value))
        return results

    def _policy(self, board: chess.Board, logits: torch.Tensor) -> dict[str, float]:
        mask = get_legal_moves_mask(board, self.engine.all_moves_dict)
        probs = torch.softmax(logits.masked_fill(~mask, float("-inf")), dim=-1)
        moves = {}
        for idx in torch.nonzero(mask).flatten().tolist():
            uci = self.engine.idx_to_move[idx]
            # The model sees the board from the side to move: black moves come back mirrored.
            if board.turn == chess.BLACK:
                uci = mirror_move(uci)
            moves[uci] = round(float(probs[idx]), 6)
        return dict(sorted(moves.items(), key=lambda item: -item[1]))


def _legal(board: chess.Board, uci: str) -> chess.Move | None:
    try:
        move = chess.Move.from_uci(uci)
    except ValueError:
        return None
    return move if move in board.legal_moves else None
