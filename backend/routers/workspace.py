

from fastapi import APIRouter, HTTPException, Body
from fastapi.responses import StreamingResponse
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel
from typing import List, Optional
import asyncio
import json
import traceback

router = APIRouter()


# ── Pydantic Schemas ──────────────────────────────────────────────────────────

class WalkshedPreviewRequest(BaseModel):
    pois: List[dict]
    distance: int = 400
    walk_m: Optional[int] = None
    interval: int = 50
    sample_interval: Optional[int] = None
    single_direction: bool = True
    site_polygon: Optional[List[dict]] = None


# ── Walkshed Preview ──────────────────────────────────────────────────────────

@router.post("/analysis/modules/workspace/preview_walkshed")
async def preview_walkshed_workspace(req: WalkshedPreviewRequest):
    """
    Unified workspace-level endpoint for street network and point preview.
    Accepts both legacy field names (distance/interval) and porosity aliases (walk_m/sample_interval).
    """
    try:
        from analysis_modules.street_facade_analysis import generate_walkshed_preview
        effective_distance = req.walk_m if req.walk_m is not None else req.distance
        effective_interval = req.sample_interval if req.sample_interval is not None else req.interval

        geojson = await run_in_threadpool(
            generate_walkshed_preview, req.pois, effective_distance,
            effective_interval, req.site_polygon
        )
        roads = {
            "type": "FeatureCollection",
            "features": [f for f in geojson["features"]
                         if f["properties"]["type"] == "road_segment"]
        }
        points = [f["geometry"]["coordinates"] for f in geojson["features"]
                  if f["properties"]["type"] == "sample_point"]
        formatted_points = [{"lat": p[1], "lng": p[0]} for p in points]
        return {"roads": roads, "points": formatted_points}
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/analysis/modules/street_facade_analysis/preview_walkshed")
def preview_walkshed_legacy(req: WalkshedPreviewRequest):
    """Legacy alias — kept for backward compatibility. Prefer workspace endpoint."""
    try:
        from analysis_modules.street_facade_analysis import generate_walkshed_preview
        geojson = generate_walkshed_preview(req.pois, req.distance, req.interval)
        return geojson
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))



# ── Segmentation Streaming Endpoint ──────────────────────────────────────────

@router.post("/analysis/modules/street_facade_analysis/segment")
async def segment_images(payload: dict = Body(...)):
    """
    Cache-aware Mask2Former segmentation stream.
    Uses the unified gsv_cache (H3-keyed) via services/gsv_cache.py.
    Falls back to legacy sam_cache.db during migration period.
    """
    async def _stream():
        import sqlite3, hashlib, os as _os
        from panoptic_service import panoptic_service

        # During Phase 2 migration, still write to legacy cache path
        # TODO: switch to services/gsv_cache.py after unified cache is live
        _db_path = _os.path.join(_os.path.dirname(_os.path.dirname(__file__)),
                                 "data", "sam_retail_images", "sam_cache.db")
        _os.makedirs(_os.path.dirname(_db_path), exist_ok=True)
        try:
            with sqlite3.connect(_db_path) as _c:
                _c.execute('''CREATE TABLE IF NOT EXISTS gsv_cache (
                    id TEXT PRIMARY KEY, lat REAL, lng REAL, heading REAL,
                    raw_b64 TEXT, masked_b64 TEXT, features_json TEXT)''')
        except Exception as dbe:
            print(f"[Segmentation] DB init warning: {dbe}")

        try:
            images = payload.get("images", [])
            total = len(images)
            if not images:
                yield json.dumps({"event": "error", "message": "No images provided"}) + "\n"
                return

            cache_hits = cache_misses = 0
            for i, img in enumerate(images):
                image_b64 = img.get("image_b64", "")
                lat = img.get("lat")
                lng = img.get("lng")
                side = img.get("side", "")
                heading = img.get("heading", 0)

                if not image_b64 or image_b64.startswith("http"):
                    yield json.dumps({
                        "event": "image_segmented",
                        "message": f"Skipped {i+1}/{total} (URL-only)",
                        "sample": {**img, "masked_b64": None, "cached_features": None}
                    }) + "\n"
                    continue

                cache_key_str = f"{round(lat,5) if lat else 0}_{round(lng,5) if lng else 0}_{round(float(heading),1)}_{side}"
                cache_key = hashlib.md5(cache_key_str.encode()).hexdigest()

                cached_row = None
                try:
                    with sqlite3.connect(_db_path) as _c:
                        _c.row_factory = sqlite3.Row
                        cached_row = _c.execute(
                            "SELECT masked_b64, features_json FROM gsv_cache WHERE id = ?",
                            (cache_key,)
                        ).fetchone()
                except Exception as ce:
                    print(f"[Segmentation] Cache read error (non-fatal): {ce}")

                if cached_row and cached_row["features_json"]:
                    cache_hits += 1
                    yield json.dumps({"event": "segmenting",
                                      "message": f"Image {i+1}/{total} — cache hit"}) + "\n"
                    yield json.dumps({
                        "event": "image_segmented", "index": i, "cache_hit": True,
                        "sample": {
                            "lat": lat, "lng": lng, "side": side,
                            "poi_name": img.get("poi_name"),
                            "image_b64": image_b64,
                            "masked_b64": cached_row["masked_b64"],
                            "cached_features": json.loads(cached_row["features_json"])
                        }
                    }) + "\n"
                    continue

                cache_misses += 1
                yield json.dumps({"event": "segmenting",
                                  "message": f"Segmenting {i+1}/{total} via Mask2Former…"}) + "\n"
                try:
                    analysis = panoptic_service.process_image(image_b64)
                    cached_features = {
                        "colors": analysis.get("colors"),
                        "stats": analysis.get("stats"),
                        "instances": analysis.get("instances"),
                        "category_masks": analysis.get("category_masks"),
                    }
                    try:
                        with sqlite3.connect(_db_path) as _c:
                            _c.execute('''
                                INSERT INTO gsv_cache
                                    (id, lat, lng, heading, raw_b64, masked_b64, features_json)
                                VALUES (?, ?, ?, ?, ?, ?, ?)
                                ON CONFLICT(id) DO UPDATE SET
                                    masked_b64=excluded.masked_b64,
                                    features_json=excluded.features_json''',
                                (cache_key, lat, lng, heading, image_b64,
                                 analysis.get("masked_b64"), json.dumps(cached_features)))
                    except Exception as se:
                        print(f"[Segmentation] Cache write error (non-fatal): {se}")

                    yield json.dumps({
                        "event": "image_segmented", "index": i, "cache_hit": False,
                        "sample": {
                            "lat": lat, "lng": lng, "side": side,
                            "poi_name": img.get("poi_name"),
                            "image_b64": image_b64,
                            "masked_b64": analysis.get("masked_b64"),
                            "cached_features": cached_features,
                        }
                    }) + "\n"
                except Exception as e:
                    print(f"[Segmentation] Mask2Former error on image {i+1}: {e}")
                    yield json.dumps({"event": "error", "message": str(e)}) + "\n"

            print(f"[Segmentation] Done — {cache_hits} hits / {cache_misses} ML / {total} total")
        except Exception as e:
            yield json.dumps({"event": "error", "message": f"Stream error: {str(e)}"}) + "\n"

        yield json.dumps({"event": "done", "message": "Segmentation complete"}) + "\n"

    return StreamingResponse(_stream(), media_type="application/x-ndjson")


# ── Debug & Utility ───────────────────────────────────────────────────────────

@router.post("/analysis/clear-segmentation")
async def clear_segmentation():
    try:
        from panoptic_service import panoptic_service
        panoptic_service.clear_results()
        return {"status": "ok"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/analysis/debug/segformer")
async def debug_segformer():
    try:
        from panoptic_service import panoptic_service
        return {
            "status": "ready",
            "model": panoptic_service.model_name,
            "device": str(panoptic_service.device),
        }
    except Exception as e:
        return {"error": str(e)}


@router.get("/analysis/pois/search")
def search_pois(lat: float, lng: float, query: str, radius_km: float = 2.0):
    """Tailored POI search using backend OSMnx caching."""
    try:
        from airport_planning.data_ingestion import get_nearby_poi
        pois = get_nearby_poi(lat, lng, radius_km=radius_km)
        lower_q = query.lower()
        results = [p for p in pois
                   if p.get("name") and p["name"] != "Unknown"
                   and lower_q in p["name"].lower()]
        return {"status": "success", "results": results[:20]}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# Global cache for offline POIs and known chains
_offline_poi_cache = None
_known_chains_cache = set()
_known_websites_cache = {}

@router.get("/analysis/pois/area")
def get_pois_in_area(lat: float, lng: float, radius_km: float = 0.6):
    """Get all commercial and public POIs within a radius completely OFFLINE using boston_pois.geojson."""
    global _offline_poi_cache, _known_chains_cache, _known_websites_cache
    try:
        import os, json, math
        
        if _offline_poi_cache is None:
            db_path = os.path.join(os.path.dirname(__file__), "..", "data", "boston_pois.geojson")
            chains_path = os.path.join(os.path.dirname(__file__), "..", "data", "known_chains_boston.json")
            
            if not os.path.exists(db_path):
                raise HTTPException(status_code=404, detail="boston_pois.geojson offline db not found")
                
            with open(db_path, "r", encoding="utf-8") as f:
                _offline_poi_cache = json.load(f)
            print(f"[Offline POI] Loaded {_offline_poi_cache.get('features', []).__len__()} POIs into memory cache.")
            
            if os.path.exists(chains_path):
                with open(chains_path, "r", encoding="utf-8") as f:
                    _known_chains_cache = set(json.load(f))
                print(f"[Offline POI] Loaded {len(_known_chains_cache)} known chains into memory cache.")
            
            websites_path = os.path.join(os.path.dirname(__file__), "..", "data", "known_websites_boston.json")
            if os.path.exists(websites_path):
                with open(websites_path, "r", encoding="utf-8") as f:
                    _known_websites_cache = json.load(f)
                print(f"[Offline POI] Loaded {len(_known_websites_cache)} known websites into memory cache.")
            
        geojson = _offline_poi_cache
        
        # 1 degree of lat = ~111km
        lat_deg_per_km = 1 / 111.0
        lng_deg_per_km = 1 / (111.0 * math.cos(math.radians(lat)))
        
        # Bounding box filter first (fast)
        lat_min, lat_max = lat - (radius_km * lat_deg_per_km), lat + (radius_km * lat_deg_per_km)
        lng_min, lng_max = lng - (radius_km * lng_deg_per_km), lng + (radius_km * lng_deg_per_km)
        
        results = []
        results = []
        for feat in geojson.get("features", []):
            geom = feat.get("geometry", {})
            geom_type = geom.get("type")
            coords = geom.get("coordinates")
            
            p_lng, p_lat = None, None
            if geom_type == "Point" and coords and len(coords) >= 2:
                p_lng, p_lat = coords[0], coords[1]
            elif geom_type == "Polygon" and coords and len(coords) > 0 and len(coords[0]) > 0:
                # Naive centroid of outer ring
                pts = coords[0]
                p_lng = sum(p[0] for p in pts) / len(pts)
                p_lat = sum(p[1] for p in pts) / len(pts)
            elif geom_type == "MultiPolygon" and coords and len(coords) > 0 and len(coords[0]) > 0 and len(coords[0][0]) > 0:
                pts = coords[0][0]
                p_lng = sum(p[0] for p in pts) / len(pts)
                p_lat = sum(p[1] for p in pts) / len(pts)

            if p_lng is not None and p_lat is not None:
                if lat_min <= p_lat <= lat_max and lng_min <= p_lng <= lng_max:
                    # Haversine distance
                    dlat = math.radians(p_lat - lat)
                    dlng = math.radians(p_lng - lng)
                    a = math.sin(dlat/2) * math.sin(dlat/2) + math.cos(math.radians(lat)) \
                        * math.cos(math.radians(p_lat)) * math.sin(dlng/2) * math.sin(dlng/2)
                    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1-a))
                    dist_km = 6371 * c
                    
                    if dist_km <= radius_km:
                        props = feat.get("properties", {})
                        name = props.get("name")
                        if name and name != "Unknown":
                            poi_type = (props.get("amenity") or props.get("shop") or 
                                        props.get("leisure") or props.get("tourism") or 
                                        props.get("office") or props.get("building") or "other")
                            
                            # Process Ownership Classification
                            ownership = "independent"
                            if name in _known_chains_cache:
                                ownership = "corporate"
                            elif props.get("brand:wikidata") or props.get("brand:wikipedia"):
                                ownership = "corporate"
                            website = props.get("website") or props.get("contact:website") or _known_websites_cache.get(name, "")
                            
                            results.append({
                                "id": props.get("id", ""),
                                "name": name,
                                "type": poi_type,
                                "ownership": ownership,
                                "website": website,
                                "coords": {"lat": p_lat, "lng": p_lng}
                            })
                                
        return {"status": "success", "results": results}
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
