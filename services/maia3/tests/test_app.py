import pytest
from fastapi.testclient import TestClient

from maia3_service.app import app

ITALIAN = ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6"]


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def policy(client, *positions):
    response = client.post("/policy", json={"positions": list(positions)})
    assert response.status_code == 200, response.text
    return response.json()["positions"]


def test_health(client):
    assert client.get("/health").json() == {"status": "ok", "model": "maia3-5m"}


def test_start_position_lists_every_legal_move(client):
    [result] = policy(client, {"elo_self": 1500, "elo_oppo": 1500})
    assert len(result["moves"]) == 20
    assert sum(result["moves"].values()) == pytest.approx(1, abs=1e-3)
    assert list(result["moves"])[0] in {"e2e4", "d2d4"}
    assert sum(result["wdl"]) == 1000
    assert result["after"] == {}


def test_black_moves_are_not_mirrored(client):
    [result] = policy(client, {"moves": ["e2e4"], "elo_self": 1500, "elo_oppo": 1500})
    assert len(result["moves"]) == 20
    assert "e7e5" in result["moves"] and "c7c5" in result["moves"]
    assert "e2e4" not in result["moves"]


def test_batch_reads_each_rating(client):
    weak, strong = policy(
        client,
        {"moves": ITALIAN, "elo_self": 600, "elo_oppo": 600},
        {"moves": ITALIAN, "elo_self": 2400, "elo_oppo": 2400},
    )
    assert weak["moves"].keys() == strong["moves"].keys()
    assert weak["moves"] != strong["moves"]
    assert "e1g1" in weak["moves"]


def test_fen_with_history_matches_the_same_position(client):
    fen = "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4"
    [from_fen, from_moves] = policy(
        client,
        {"fen": fen, "elo_self": 1500, "elo_oppo": 1500},
        {"moves": ITALIAN, "elo_self": 1500, "elo_oppo": 1500},
    )
    assert from_fen["moves"].keys() == from_moves["moves"].keys()


def test_wdl_after_asked_moves_is_for_the_mover(client):
    # Black can take the hanging queen on d4.
    fen = "rnb1kbnr/pppp1ppp/8/4p3/3Q4/8/PPP1PPPP/RNB1KBNR b KQkq - 0 3"
    [result] = policy(
        client, {"fen": fen, "elo_self": 1500, "elo_oppo": 1500, "wdl_for": ["e5d4", "a7a6"]}
    )
    assert set(result["after"]) == {"e5d4", "a7a6"}
    take, ignore = result["after"]["e5d4"], result["after"]["a7a6"]
    assert sum(take) == 1000
    assert take[0] > ignore[0]


def test_promotion_moves_carry_the_piece(client):
    [result] = policy(client, {"fen": "8/4P1k1/8/8/8/8/8/4K3 w - - 0 1", "elo_self": 1500, "elo_oppo": 1500})
    assert {"e7e8q", "e7e8n"} <= result["moves"].keys()


def test_finished_games(client):
    mate, stalemate = policy(
        client,
        {"moves": ["f2f3", "e7e5", "g2g4", "d8h4"], "elo_self": 1500, "elo_oppo": 1500},
        {"fen": "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1", "elo_self": 1500, "elo_oppo": 1500},
    )
    assert mate == {"moves": {}, "wdl": [0, 0, 1000], "after": {}}
    assert stalemate == {"moves": {}, "wdl": [0, 1000, 0], "after": {}}


@pytest.mark.parametrize(
    "position, message",
    [
        ({"moves": ["e2e5"]}, "position 1: illegal move e2e5"),
        ({"fen": "not a fen"}, "position 1: bad fen"),
        ({"wdl_for": ["e7e5"]}, "position 1: illegal move e7e5"),
    ],
)
def test_rejects_bad_positions(client, position, message):
    ok = {"elo_self": 1500, "elo_oppo": 1500}
    response = client.post("/policy", json={"positions": [ok, {**ok, **position}]})
    assert response.status_code == 422
    assert response.json()["detail"].startswith(message)


def test_rejects_empty_and_oversized_batches(client):
    assert client.post("/policy", json={"positions": []}).status_code == 422
    many = [{"elo_self": 1500, "elo_oppo": 1500}] * 65
    assert client.post("/policy", json={"positions": many}).status_code == 422
