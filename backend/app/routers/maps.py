import json
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.cache import (
    _CACHE_MISS,
    cache_get_json,
    cache_set_json,
    invalidate_map_cache,
    l1_get,
    l1_set,
)
from app.database import get_db
from app.models.user import User
from app.points import award_points, record_daily_item
from app.schemas.maps import (
    MapCheckRequest,
    MapCheckResponse,
    MapDetailOut,
    MapPlaceOut,
    MapProgressOut,
    MapSummaryOut,
)
from app.security import get_current_mutable_user, get_current_user

router = APIRouter(prefix="/maps", tags=["maps"])

MAPS_ROOT = Path(__file__).resolve().parents[3] / "content" / "maps"
MAP_ORDER = ["world", "india_political", "india_rivers_lakes", "tamil_nadu"]


def _read_map_json(map_id: str) -> dict:
    if map_id not in MAP_ORDER:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Map not found")
    l1_key = f"l1:map:static:{MAPS_ROOT}:{map_id}"
    cached_l1 = l1_get(l1_key)
    if cached_l1 is not _CACHE_MISS and isinstance(cached_l1, dict):
        return cached_l1

    cache_key = f"map:static:{map_id}"
    cached = cache_get_json(cache_key)
    if isinstance(cached, dict):
        l1_set(l1_key, cached, ttl_seconds=3600)
        return cached

    path = MAPS_ROOT / f"{map_id}.json"
    if not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Map data missing")
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Map data invalid") from exc

    cache_set_json(cache_key, data, ttl_seconds=3600)
    l1_set(l1_key, data, ttl_seconds=3600)
    return data


def _get_map_place_lookup(map_id: str) -> dict[str, dict]:
    """Return place_id -> place dict cached in L1 RAM and Redis so map checks never re-parse full JSON."""
    if map_id not in MAP_ORDER:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Map not found")
    l1_key = f"l1:map:lookup:{MAPS_ROOT}:{map_id}"
    cached_l1 = l1_get(l1_key)
    if cached_l1 is not _CACHE_MISS and isinstance(cached_l1, dict) and cached_l1:
        return cached_l1

    cache_key = f"map:lookup:{map_id}"
    cached = cache_get_json(cache_key)
    if isinstance(cached, dict) and cached:
        l1_set(l1_key, cached, ttl_seconds=3600)
        return cached

    data = _read_map_json(map_id)
    lookup = {p["id"]: p for p in data.get("places", []) if isinstance(p, dict) and p.get("id")}
    cache_set_json(cache_key, lookup, ttl_seconds=3600)
    l1_set(l1_key, lookup, ttl_seconds=3600)
    return lookup


def _parse_user_maps(raw: str | None, user_id: int | None = None) -> dict[str, dict]:
    if user_id is not None:
        cached = cache_get_json(f"map:userstate:{user_id}")
        if isinstance(cached, dict):
            return cached
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            if user_id is not None:
                cache_set_json(f"map:userstate:{user_id}", parsed, ttl_seconds=300)
            return parsed
    except (json.JSONDecodeError, ValueError, TypeError):
        pass
    return {}


def _map_progress_for(state: dict[str, dict], map_id: str) -> dict:
    entry = state.get(map_id, {})
    return {
        "learned_ids": list(entry.get("learned_ids", [])),
        "correct_ids": list(entry.get("correct_ids", [])),
        "attempts": {str(k): int(v) for k, v in (entry.get("attempts") or {}).items()},
        "points_awarded": {str(k): int(v) for k, v in (entry.get("points_awarded") or {}).items()},
    }


@router.get("", response_model=list[MapSummaryOut])
def list_maps(current_user: User = Depends(get_current_user)) -> list[MapSummaryOut]:
    cache_key = f"maps:list:{current_user.id}"
    cached = cache_get_json(cache_key)
    if isinstance(cached, list):
        return [MapSummaryOut(**item) for item in cached]

    user_maps = _parse_user_maps(current_user.global_map_state, current_user.id)
    out: list[MapSummaryOut] = []
    for map_id in MAP_ORDER:
        data = _read_map_json(map_id)
        prog = _map_progress_for(user_maps, map_id)
        places = data.get("places", [])
        out.append(
            MapSummaryOut(
                id=data["id"],
                title=data["title"],
                subtitle=data.get("subtitle", ""),
                source=data.get("source", ""),
                place_count=len(places),
                learned_count=len(set(prog["learned_ids"])),
                tested_count=len(set(prog["correct_ids"])),
            )
        )
    cache_set_json(cache_key, [item.model_dump() for item in out], ttl_seconds=120)
    return out


@router.get("/{map_id}", response_model=MapDetailOut)
def get_map_detail(
    map_id: str,
    current_user: User = Depends(get_current_user),
) -> MapDetailOut:
    cache_key = f"map:detail:{current_user.id}:{map_id}"
    cached = cache_get_json(cache_key)
    if isinstance(cached, dict):
        return MapDetailOut(**cached)

    data = _read_map_json(map_id)
    user_maps = _parse_user_maps(current_user.global_map_state, current_user.id)
    prog = _map_progress_for(user_maps, map_id)
    res = MapDetailOut(
        id=data["id"],
        title=data["title"],
        subtitle=data.get("subtitle", ""),
        source=data.get("source", ""),
        viewBox=data["viewBox"],
        bounds=data["bounds"],
        places=[MapPlaceOut(**p) for p in data.get("places", [])],
        progress=MapProgressOut(
            learned_ids=prog["learned_ids"],
            correct_ids=prog["correct_ids"],
            attempts=prog["attempts"],
        ),
    )
    cache_set_json(cache_key, res.model_dump(), ttl_seconds=120)
    return res


@router.post("/{map_id}/check", response_model=MapCheckResponse)
def check_map_place(
    map_id: str,
    body: MapCheckRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_mutable_user),
) -> MapCheckResponse:
    place_lookup = _get_map_place_lookup(map_id)
    if body.place_id not in place_lookup:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Place ID not found in map")

    user_maps = _parse_user_maps(current_user.global_map_state, current_user.id)
    prog = _map_progress_for(user_maps, map_id)

    points_delta = 0
    is_correct = False

    if body.action == "learn":
        if body.place_id not in prog["learned_ids"]:
            prog["learned_ids"].append(body.place_id)
    else:
        tapped = body.tapped_id or ""
        if tapped not in place_lookup:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Tapped pin not found in map")
        prior_attempts = int(prog["attempts"].get(body.place_id, 0))
        is_correct = tapped == body.place_id
        prog["attempts"][body.place_id] = prior_attempts + 1

        points_delta = award_points(prog["points_awarded"], f"map:{map_id}:{body.place_id}", is_correct, prior_attempts)
        if points_delta > 0:
            current_user.points = int(current_user.points or 0) + points_delta
        if is_correct and body.place_id not in prog["correct_ids"]:
            prog["correct_ids"].append(body.place_id)

        record_daily_item(
            db,
            current_user.id,
            None,
            "question",
            f"global-map:{map_id}:{body.place_id}",
            is_correct=is_correct,
        )

    user_maps[map_id] = prog
    current_user.global_map_state = json.dumps(user_maps)
    db.commit()
    db.refresh(current_user)
    cache_set_json(f"map:userstate:{current_user.id}", user_maps, ttl_seconds=300)
    invalidate_map_cache(current_user.id, map_id)

    return MapCheckResponse(
        map_id=map_id,
        action=body.action,
        place_id=body.place_id,
        tapped_id=body.tapped_id,
        correct=is_correct,
        points_delta=points_delta,
        user_points=int(current_user.points or 0),
        progress=MapProgressOut(
            learned_ids=prog["learned_ids"],
            correct_ids=prog["correct_ids"],
            attempts=prog["attempts"],
        ),
    )
