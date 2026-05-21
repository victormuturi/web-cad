"""
gsv_fetcher.py — Google Street View Static API image fetcher
=============================================================
Fetches imagery for a list of sample points produced by sample_points.py.
Handles caching so re-runs don't re-download.

Usage:
    from logistics_pipeline.gsv_fetcher import fetch_images_for_points
    images = fetch_images_for_points(points, api_key="YOUR_KEY")
    # images[i] = {"lat", "lng", "bearing", "heading", "base64_image", "cached"}

Cost note (as of 2024):
    First 28,000 requests/month FREE → covers ~7,000 points × 4 directions.
    Beyond that: $7 / 1,000 requests.
"""

import os
import base64
import hashlib
import json
import math
import requests
from pathlib import Path
from typing import List, Dict, Any, Optional

# ── Config ─────────────────────────────────────────────────────────────────────
GSV_BASE_URL = "https://maps.googleapis.com/maps/api/streetview"
GSV_META_URL = "https://maps.googleapis.com/maps/api/streetview/metadata"

DEFAULT_SIZE  = "640x480"   # max free-tier size
DEFAULT_FOV   = "90"        # degrees horizontal
DEFAULT_PITCH = "-5"        # look slightly downward toward road level

# ── Cache directory ────────────────────────────────────────────────────────────
_CACHE_DIR = Path(__file__).parent.parent / "data" / "gsv_cache"
_CACHE_DIR.mkdir(parents=True, exist_ok=True)


def _cache_key(lat: float, lng: float, heading: int) -> str:
    """Deterministic key for caching. Round coords to 6 decimal places (~0.1m)."""
    tag = f"{lat:.6f},{lng:.6f},h{heading}"
    return hashlib.md5(tag.encode()).hexdigest()


def _cache_path(lat: float, lng: float, heading: int) -> Path:
    return _CACHE_DIR / f"{_cache_key(lat, lng, heading)}.json"


def _load_cache(lat: float, lng: float, heading: int) -> Optional[Dict]:
    p = _cache_path(lat, lng, heading)
    if p.exists():
        with open(p) as f:
            return json.load(f)
    return None


def _save_cache(lat: float, lng: float, heading: int, data: Dict):
    p = _cache_path(lat, lng, heading)
    with open(p, "w") as f:
        json.dump(data, f)


# ── Panorama availability check ─────────────────────────────────────────────────

def check_pano_available(lat: float, lng: float, api_key: str, radius: int = 25) -> bool:
    """
    Check if a GSV panorama exists near the point (free metadata request).
    Returns True if imagery is available within `radius` metres.
    """
    params = {
        "location": f"{lat},{lng}",
        "key": api_key,
        "radius": str(radius),
        "source": "outdoor",
    }
    try:
        headers = {"Referer": "http://localhost:5173"}
        r = requests.get(GSV_META_URL, params=params, headers=headers, timeout=8)
        data = r.json()
        return data.get("status") == "OK"
    except Exception as e:
        print(f"[GSV] metadata check failed for {lat},{lng}: {e}")
        return False


# ── Single-image fetch ──────────────────────────────────────────────────────────

def fetch_gsv_image(
    lat: float,
    lng: float,
    heading: int,
    api_key: str,
    size: str = DEFAULT_SIZE,
    fov: str = DEFAULT_FOV,
    pitch: str = DEFAULT_PITCH,
) -> Dict[str, Any]:
    """
    Fetch one GSV static image, returning a dict with:
      {base64_image, heading, lat, lng, cached, ok}
    Images are cached to disk so retries are free.
    """
    cached = _load_cache(lat, lng, heading)
    if cached:
        return {**cached, "cached": True}

    if not api_key:
        return {"ok": False, "error": "no_api_key", "lat": lat, "lng": lng, "heading": heading}

    params = {
        "location": f"{lat},{lng}",
        "heading": str(heading),
        "size": size,
        "fov": fov,
        "pitch": pitch,
        "source": "outdoor",
        "key": api_key,
    }

    try:
        headers = {"Referer": "http://localhost:5173"}
        resp = requests.get(GSV_BASE_URL, params=params, headers=headers, timeout=15)
        resp.raise_for_status()

        # GSV returns a grey "no image" jpeg if the pano is missing.
        # Check content-type to be safe.
        if "image" not in resp.headers.get("Content-Type", ""):
            return {"ok": False, "error": "non_image_response", "lat": lat, "lng": lng, "heading": heading}

        b64 = base64.b64encode(resp.content).decode("utf-8")
        result = {
            "ok": True,
            "lat": lat,
            "lng": lng,
            "heading": heading,
            "base64_image": b64,
            "cached": False,
        }
        _save_cache(lat, lng, heading, result)
        return result

    except requests.exceptions.HTTPError as e:
        print(f"[GSV] HTTP error {e.response.status_code} at {lat},{lng}: {e}")
        return {"ok": False, "error": str(e), "lat": lat, "lng": lng, "heading": heading}
    except Exception as e:
        print(f"[GSV] Fetch error at {lat},{lng}/{heading}: {e}")
        return {"ok": False, "error": str(e), "lat": lat, "lng": lng, "heading": heading}


# ── Multi-bearing fetch for one sample point ────────────────────────────────────

def fetch_point_images(
    lat: float,
    lng: float,
    primary_bearing: float,
    api_key: str,
    directions: int = 4,
) -> List[Dict[str, Any]]:
    """
    Fetch {directions} images around a sample point.

    By default: North (0°), East (90°), South (180°), West (270°).
    If a primary_bearing is set (road direction), we use:
      forward, right, backward, left relative to the road.
    """
    step = 360 // directions
    headings = [(int(primary_bearing + i * step) % 360) for i in range(directions)]

    results = []
    for h in headings:
        img = fetch_gsv_image(lat, lng, h, api_key)
        if img.get("ok"):
            results.append(img)

    print(f"[GSV] {len(results)}/{directions} images fetched at {lat:.5f},{lng:.5f}")
    return results


# ── Batch fetch for all sample points ──────────────────────────────────────────

def fetch_images_for_points(
    points: List[Dict[str, Any]],
    api_key: str,
    directions: int = 4,
    check_availability: bool = False,
) -> Dict[str, List[Dict[str, Any]]]:
    """
    Fetch imagery for all sample points.

    Args:
        points: List of {lat, lng, bearing} dicts (from sample_points.py).
        api_key: Google Maps API key.
        directions: How many headings per point (4 = N/E/S/W).
        check_availability: If True, skip points with no nearby pano (costs 1 free meta req each).

    Returns:
        Dict keyed by "{lat:.5f},{lng:.5f}" → list of image dicts.
    """
    results: Dict[str, List[Dict]] = {}
    skipped = 0

    for i, pt in enumerate(points):
        lat = pt["lat"]
        lng = pt["lng"]
        bearing = pt.get("bearing", 0.0)
        key = f"{lat:.5f},{lng:.5f}"

        if check_availability:
            if not check_pano_available(lat, lng, api_key):
                skipped += 1
                continue

        imgs = fetch_point_images(lat, lng, bearing, api_key, directions)
        if imgs:
            results[key] = imgs

        if (i + 1) % 10 == 0:
            total_fetched = sum(len(v) for v in results.values())
            print(f"[GSV] Progress: {i+1}/{len(points)} points | {total_fetched} images | {skipped} skipped")

    total = sum(len(v) for v in results.values())
    print(f"[GSV] Done. {total} images for {len(results)} points ({skipped} skipped).")
    return results


# ── Cache stats ─────────────────────────────────────────────────────────────────

def cache_stats() -> Dict[str, Any]:
    files = list(_CACHE_DIR.glob("*.json"))
    # Estimate byte size of all cached b64 images
    total_bytes = sum(f.stat().st_size for f in files)
    return {
        "cached_images": len(files),
        "cache_size_mb": round(total_bytes / 1e6, 1),
        "cache_dir": str(_CACHE_DIR),
    }
