"""
storefront_analyzer.py — Module 2, Phase 2: Signage + Storefront Analysis
==========================================================================
Pipeline per GSV frame:
  1. Extract signboard crops from Mask2Former segmentation (class 43).
  2. If no crops found, fall back to whole-image VLM analysis.
  3. Read each crop with Qwen2.5-VL via Ollama (fallback: LLaVA).
  4. Enrich with OSM POI data within 30 m of the point.
  5. Cross-reference against Boston business license registry.
  6. Return StorefrontRecord list + per-point demand aggregates.

Graceful degradation order:
  Qwen2.5-VL → LLaVA → stub result
  OSM POI → skip enrichment
  Registry → registered=None
"""

import base64
import io
import json
import math
import time
import cv2
import numpy as np
from pathlib import Path
from typing import Dict, Any, List, Optional, Tuple

# ── Optional heavy deps ────────────────────────────────────────────────────────

try:
    import ollama
    _HAS_OLLAMA = True
except ImportError:
    _HAS_OLLAMA = False
    print("[Storefront] ollama not installed — VLM analysis skipped.")

try:
    import pandas as pd
    from rapidfuzz import fuzz
    _HAS_REGISTRY = True
except ImportError:
    _HAS_REGISTRY = False
    print("[Storefront] pandas/rapidfuzz not installed — registry cross-ref disabled.")

try:
    import requests as _requests
    _HAS_REQUESTS = True
except ImportError:
    _HAS_REQUESTS = False


# ── Constants ──────────────────────────────────────────────────────────────────

# Mask2Former ADE20K class indices
_SIGN_CLASSES      = {43}        # signboard / shop sign
_BUILDING_CLASSES  = {1, 2, 48}  # building, sky_scraper, house
_PERSON_CLASSES    = {12}        # person

# Delivery dependency weights
_DEPENDENCY_WEIGHT = {"high": 1.0, "medium": 0.5, "low": 0.1, "unknown": 0.3}

# Business types that strongly signal high delivery dependency
_HIGH_DEP_TYPES = {"restaurant", "cafe", "grocery", "pharmacy",
                   "hardware", "wholesale", "florist", "bakery",
                   "pet_shop", "supermarket", "convenience"}

# Boston registry CSV (optional)
_REGISTRY_PATH = Path(__file__).parent.parent / "data" / "boston_business_licenses.csv"
_registry_df: Optional[Any] = None  # lazy-loaded


# ── VLM prompt ─────────────────────────────────────────────────────────────────

_CROP_PROMPT = """You are analyzing a street-level storefront or business sign.
Return ONLY a JSON object with these exact keys:

{
  "business_name": "name or empty string",
  "business_type": "one of: restaurant, cafe, grocery, pharmacy, hardware, wholesale, salon, laundromat, office, clinic, religious, residential, industrial, unknown",
  "delivery_dependency": "high, medium, low, or unknown",
  "delivery_dependency_reason": "one sentence",
  "language": "primary language on sign, e.g. English, Spanish, Portuguese",
  "storefront_character": "open, closed, or mixed",
  "informal_indicators": ["list of strings observed, e.g. hand-painted sign, goods on sidewalk"],
  "confidence": 0.0
}

HIGH dependency: restaurants, cafes, groceries, pharmacies, hardware, wholesale, florists.
MEDIUM: salons, laundromats, convenience stores.
LOW: law offices, clinics, gyms.
Return ONLY valid JSON. No markdown fences."""

_FRAME_PROMPT = """You are analyzing a street-level Google Street View image.
Identify ALL businesses or storefronts visible. For each one, return a JSON array:

[
  {
    "business_name": "name or empty string",
    "business_type": "restaurant | cafe | grocery | pharmacy | hardware | wholesale | salon | laundromat | office | clinic | religious | residential | industrial | unknown",
    "delivery_dependency": "high | medium | low | unknown",
    "delivery_dependency_reason": "one sentence",
    "language": "primary language on sign",
    "storefront_character": "open | closed | mixed",
    "informal_indicators": ["list of strings"],
    "confidence": 0.0
  }
]

If no businesses are visible, return an empty array [].
Return ONLY valid JSON. No markdown, no explanation."""


# ── Registry (lazy-load) ───────────────────────────────────────────────────────

def _load_registry() -> Optional[Any]:
    global _registry_df
    if _registry_df is not None:
        return _registry_df
    if not _HAS_REGISTRY or not _REGISTRY_PATH.exists():
        return None
    try:
        _registry_df = pd.read_csv(_REGISTRY_PATH, low_memory=False)
        _registry_df.columns = [c.lower().strip() for c in _registry_df.columns]
        print(f"[Storefront] Registry loaded: {len(_registry_df)} records from {_REGISTRY_PATH.name}")
        return _registry_df
    except Exception as e:
        print(f"[Storefront] Registry load error: {e}")
        return None


# ── Crop extraction ─────────────────────────────────────────────────────────────

def extract_signboard_crops(
    base64_image: str,
    seg_map: np.ndarray,
    min_pixel_area: int = 200,
    max_crops: int = 4,
) -> List[Dict[str, Any]]:
    """
    Extract bounding-box crops around every detected signboard (class 43)
    from the Mask2Former segmentation map.

    Returns list of {base64_crop, bbox, pixel_area}, sorted largest first.
    Returns empty list if no signs detected (caller should use whole-frame fallback).
    """
    if seg_map is None:
        return []

    if "," in base64_image:
        base64_image = base64_image.split(",")[1]

    try:
        img_bytes = base64.b64decode(base64_image)
        nparr = np.frombuffer(img_bytes, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    except Exception as e:
        print(f"[Storefront] Image decode error: {e}")
        return []

    if img is None:
        return []

    h, w = img.shape[:2]

    # Build a combined sign mask from all sign-related classes
    sign_mask = np.zeros((h, w), dtype=np.uint8)
    for cls_id in _SIGN_CLASSES:
        sign_mask[seg_map == cls_id] = 1

    n_labels, labels, stats, _ = cv2.connectedComponentsWithStats(
        sign_mask, connectivity=8
    )

    crops = []
    for i in range(1, n_labels):
        area = stats[i, cv2.CC_STAT_AREA]
        if area < min_pixel_area:
            continue

        x  = stats[i, cv2.CC_STAT_LEFT]
        y  = stats[i, cv2.CC_STAT_TOP]
        cw = stats[i, cv2.CC_STAT_WIDTH]
        ch = stats[i, cv2.CC_STAT_HEIGHT]

        # 15% padding
        pad_x = max(0, int(cw * 0.15))
        pad_y = max(0, int(ch * 0.15))
        x1 = max(0, x - pad_x)
        y1 = max(0, y - pad_y)
        x2 = min(w, x + cw + pad_x)
        y2 = min(h, y + ch + pad_y)

        crop = img[y1:y2, x1:x2]
        _, enc = cv2.imencode(".jpg", crop, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
        b64 = base64.b64encode(enc).decode("utf-8")

        crops.append({
            "base64_crop": b64,
            "bbox": {
                "x": round(x1 / w, 4),
                "y": round(y1 / h, 4),
                "w": round((x2 - x1) / w, 4),
                "h": round((y2 - y1) / h, 4),
            },
            "pixel_area": int(area),
        })

    crops.sort(key=lambda c: c["pixel_area"], reverse=True)
    print(f"[Storefront] Extracted {len(crops)} signboard crops")
    return crops[:max_crops]


# ── VLM calls ──────────────────────────────────────────────────────────────────

def _strip_json_fences(raw: str) -> str:
    """Remove ```json ... ``` markdown fences if present."""
    raw = raw.strip()
    if raw.startswith("```"):
        lines = raw.split("\n")
        # Drop opening and closing fence lines
        start = 1 if lines[0].startswith("```") else 0
        end = len(lines) - 1 if lines[-1].strip() == "```" else len(lines)
        raw = "\n".join(lines[start:end])
    return raw.strip()


def _call_vlm(base64_image: str, prompt: str, model: str) -> Optional[str]:
    """
    Call an Ollama VLM model. Returns the raw string content or None on failure.
    """
    if not _HAS_OLLAMA:
        return None
    try:
        response = ollama.chat(
            model=model,
            messages=[{
                "role": "user",
                "content": prompt,
                "images": [base64_image],
            }],
        )
        return response["message"]["content"]
    except Exception as e:
        print(f"[Storefront] VLM call to {model} failed: {e}")
        return None


def read_signage_with_vlm(
    base64_image: str,
    whole_frame: bool = False,
    preferred_model: str = "qwen2.5-vl:7b",
) -> List[Dict[str, Any]]:
    """
    Read storefront(s) from an image using an Ollama VLM.

    Args:
        base64_image: Base64-encoded JPEG.
        whole_frame: If True, use the full-frame prompt (returns array).
                     If False, use the crop prompt (returns dict for one sign).
        preferred_model: Try this first; fall back to llava:7b.

    Returns: List of VLM result dicts (always a list for uniform downstream use).
    """
    prompt = _FRAME_PROMPT if whole_frame else _CROP_PROMPT

    for model in [preferred_model, "llava:7b"]:
        raw = _call_vlm(base64_image, prompt, model)
        if raw is None:
            continue

        raw = _strip_json_fences(raw)
        try:
            parsed = json.loads(raw)
            if whole_frame:
                if isinstance(parsed, list):
                    for item in parsed:
                        item["model_used"] = model
                    return parsed
                # Model sometimes returns a single object even for frame prompt
                if isinstance(parsed, dict):
                    parsed["model_used"] = model
                    return [parsed]
            else:
                if isinstance(parsed, dict):
                    parsed["model_used"] = model
                    return [parsed]
        except json.JSONDecodeError:
            print(f"[Storefront] {model} returned non-JSON. Trying fallback.")
            continue

    # All models failed
    return []


# ── OSM POI enrichment ──────────────────────────────────────────────────────────

_OSM_OVERPASS = "https://overpass-api.de/api/interpreter"

def query_osm_pois(lat: float, lng: float, radius_m: float = 30.0) -> List[Dict]:
    """
    Query OpenStreetMap Overpass API for nearby amenities.
    Returns list of {name, amenity, shop} within radius_m.
    Uses a short timeout and returns [] on any failure.
    """
    if not _HAS_REQUESTS:
        return []

    query = f"""
[out:json][timeout:10];
(
  node(around:{int(radius_m)},{lat},{lng})[amenity];
  node(around:{int(radius_m)},{lat},{lng})[shop];
  node(around:{int(radius_m)},{lat},{lng})[office];
  way(around:{int(radius_m)},{lat},{lng})[amenity];
  way(around:{int(radius_m)},{lat},{lng})[shop];
);
out center tags;
"""
    try:
        resp = _requests.post(
            _OSM_OVERPASS,
            data={"data": query},
            timeout=12,
        )
        resp.raise_for_status()
        elements = resp.json().get("elements", [])
        pois = []
        for el in elements:
            tags = el.get("tags", {})
            pois.append({
                "name":    tags.get("name", ""),
                "amenity": tags.get("amenity", ""),
                "shop":    tags.get("shop", ""),
                "office":  tags.get("office", ""),
            })
        return pois
    except Exception as e:
        print(f"[Storefront] OSM Overpass query failed: {e}")
        return []


def _osm_to_business_type(poi: Dict) -> str:
    """Map OSM amenity/shop tag to our internal business_type."""
    amenity = poi.get("amenity", "").lower()
    shop    = poi.get("shop", "").lower()
    office  = poi.get("office", "").lower()

    MAP = {
        "restaurant": "restaurant", "fast_food": "restaurant",
        "cafe": "cafe", "coffee": "cafe",
        "pharmacy": "pharmacy", "chemist": "pharmacy",
        "supermarket": "grocery", "convenience": "grocery",
        "greengrocer": "grocery", "butcher": "grocery",
        "hardware": "hardware", "doityourself": "hardware",
        "hairdresser": "salon", "beauty": "salon",
        "laundry": "laundromat",
        "clinic": "clinic", "doctors": "clinic", "hospital": "clinic",
        "place_of_worship": "religious",
    }
    for src in [amenity, shop, office]:
        if src in MAP:
            return MAP[src]
    if amenity:
        return amenity
    if shop:
        return shop
    return "unknown"


def enrich_with_osm(
    vlm_results: List[Dict],
    lat: float,
    lng: float,
) -> Tuple[List[Dict], List[Dict]]:
    """
    Overlay OSM POI data onto VLM results.
    Returns (enriched_results, osm_pois_raw).

    If a VLM result's business_type is "unknown" but nearby OSM POI matches
    the detected business name (fuzzy), update the type from OSM.
    Also returns raw OSM POIs so they can be stored separately.
    """
    pois = query_osm_pois(lat, lng)
    if not pois or not _HAS_REGISTRY:
        return vlm_results, pois

    for rec in vlm_results:
        if rec.get("business_type") != "unknown":
            continue
        bname = rec.get("business_name", "").lower()
        if not bname:
            continue
        best_score = 0
        best_type  = "unknown"
        for poi in pois:
            pname = poi.get("name", "").lower()
            if not pname:
                continue
            score = fuzz.token_sort_ratio(bname, pname) if _HAS_REGISTRY else 0
            if score > best_score:
                best_score = score
                best_type  = _osm_to_business_type(poi)
        if best_score >= 65:
            rec["business_type"] = best_type
            rec["osm_enriched"] = True
    return vlm_results, pois


# ── Registry cross-reference ───────────────────────────────────────────────────

def check_registry(
    business_name: str,
    lat: float,
    lng: float,
    radius_m: float = 60.0,
    score_threshold: int = 72,
) -> Dict[str, Any]:
    """
    Check whether a detected business appears in the Boston business license registry.

    Searches within radius_m degrees of the geolocation, then fuzzy-matches the name.
    Returns: {registered, best_match, match_score, informality_signal, reason}
    """
    df = _load_registry()
    if df is None or not business_name.strip():
        return {
            "registered": None,
            "best_match": None,
            "match_score": 0,
            "informality_signal": False,
            "reason": "registry_unavailable",
        }

    lat_deg = radius_m / 111_320
    lng_deg = radius_m / (111_320 * math.cos(math.radians(lat)))

    # Spatial filter (use lat/lng columns if present)
    try:
        nearby = df[
            (df["latitude"].astype(float).sub(lat).abs() < lat_deg) &
            (df["longitude"].astype(float).sub(lng).abs() < lng_deg)
        ]
    except (KeyError, ValueError):
        nearby = df  # no location columns — name-only match

    if nearby.empty:
        return {
            "registered": False,
            "best_match": None,
            "match_score": 0,
            "informality_signal": True,
            "reason": "no_nearby_registry_records",
        }

    # Find the best name column
    name_col = next((c for c in nearby.columns if "dba" in c or "busines" in c), None)
    if name_col is None:
        name_col = next((c for c in nearby.columns if "name" in c), None)
    if name_col is None:
        return {"registered": None, "best_match": None, "match_score": 0,
                "informality_signal": False, "reason": "no_name_column"}

    target = business_name.lower().strip()
    scores = nearby[name_col].fillna("").astype(str).apply(
        lambda n: fuzz.token_sort_ratio(n.lower().strip(), target)
    )
    best_idx   = scores.idxmax()
    best_score = int(scores[best_idx])
    best_match = str(nearby.loc[best_idx, name_col])

    registered = best_score >= score_threshold
    return {
        "registered": registered,
        "best_match": best_match,
        "match_score": best_score,
        "informality_signal": not registered,
        "reason": "fuzzy_name_match" if registered else "name_below_threshold",
    }


# ── Dependency scoring ─────────────────────────────────────────────────────────

def dependency_score(record: Dict) -> float:
    """Numeric demand signal for gap scoring. 0.0 – 1.0."""
    base = _DEPENDENCY_WEIGHT.get(record.get("delivery_dependency", "unknown"), 0.3)
    # Boost if unregistered (informal — likely higher hidden delivery demand)
    if record.get("informality_signal"):
        base = min(1.0, base + 0.15)
    return round(base, 3)


# ── Per-frame pipeline ─────────────────────────────────────────────────────────

def analyze_storefront(
    base64_image: str,
    seg_map: np.ndarray,
    lat: float,
    lng: float,
    vlm_model: str = "qwen2.5-vl:7b",
    enrich_osm: bool = True,
) -> List[Dict[str, Any]]:
    """
    Full Phase 2 pipeline for a single GSV frame.

    Steps:
    1. Extract signboard crops from seg_map (class 43).
    2. If crops found → read each crop individually (crop prompt).
    3. If no crops → analyse whole frame (frame prompt, returns array).
    4. Enrich with OSM POIs (if enabled).
    5. Cross-reference each business with Boston registry.
    6. Attach lat/lng, dependency_score, informality_signal.

    Returns: List[StorefrontRecord]
    """
    # Step 1 — crops
    crops = extract_signboard_crops(base64_image, seg_map)

    # Step 2 / 3 — VLM
    if crops:
        vlm_results: List[Dict] = []
        for crop in crops:
            results = read_signage_with_vlm(
                crop["base64_crop"],
                whole_frame=False,
                preferred_model=vlm_model,
            )
            for r in results:
                r["_bbox"] = crop["bbox"]
            vlm_results.extend(results)
    else:
        print("[Storefront] No signboard crops — falling back to whole-frame VLM.")
        vlm_results = read_signage_with_vlm(
            base64_image,
            whole_frame=True,
            preferred_model=vlm_model,
        )

    if not vlm_results:
        print("[Storefront] VLM returned no results.")
        return []

    # Step 4 — OSM enrichment
    if enrich_osm:
        vlm_results, _ = enrich_with_osm(vlm_results, lat, lng)

    # Step 5 + 6 — registry + assemble records
    records = []
    for r in vlm_results:
        bname = r.get("business_name", "").strip()
        reg   = check_registry(bname, lat, lng)

        record: Dict[str, Any] = {
            "lat":                       lat,
            "lng":                       lng,
            "bbox":                      r.pop("_bbox", None),
            "business_name":             bname,
            "business_type":             r.get("business_type", "unknown"),
            "delivery_dependency":       r.get("delivery_dependency", "unknown"),
            "delivery_dependency_reason": r.get("delivery_dependency_reason", ""),
            "language":                  r.get("language", "unknown"),
            "storefront_character":      r.get("storefront_character", "unknown"),
            "informal_indicators":       r.get("informal_indicators", []),
            "confidence":                float(r.get("confidence", 0.5)),
            "model_used":                r.get("model_used", "unknown"),
            "osm_enriched":              r.get("osm_enriched", False),
            # Registry
            "registered":                reg.get("registered"),
            "registry_match":            reg.get("best_match"),
            "registry_score":            reg.get("match_score", 0),
            "informality_signal":        reg.get("informality_signal", False),
            "registry_reason":           reg.get("reason", ""),
        }
        record["dependency_score"] = dependency_score(record)
        records.append(record)

    print(f"[Storefront] {len(records)} records produced at ({lat:.5f}, {lng:.5f})")
    return records


# ── Per-point aggregation ──────────────────────────────────────────────────────

def aggregate_point(
    point_records: List[Dict],
) -> Dict[str, Any]:
    """
    Aggregate all storefront records for a single sample point into a
    demand summary used by the gap scorer.

    Returns: {lat, lng, demand_score, informal_count, high_dep_count,
              business_types, languages, all_records}
    """
    if not point_records:
        return {}

    lat = point_records[0]["lat"]
    lng = point_records[0]["lng"]

    scores        = [r["dependency_score"] for r in point_records]
    demand_score  = round(sum(scores) / len(scores), 3)
    informal_cnt  = sum(1 for r in point_records if r.get("informality_signal"))
    high_dep_cnt  = sum(1 for r in point_records
                        if r.get("delivery_dependency") == "high" or
                           r.get("business_type") in _HIGH_DEP_TYPES)

    return {
        "lat":            lat,
        "lng":            lng,
        "demand_score":   demand_score,
        "informal_count": informal_cnt,
        "high_dep_count": high_dep_cnt,
        "store_count":    len(point_records),
        "business_types": list({r.get("business_type") for r in point_records
                                if r.get("business_type") != "unknown"}),
        "languages":      list({r.get("language") for r in point_records
                                if r.get("language") not in ("unknown", "")}),
        "all_records":    point_records,
    }


# ── Multi-image per-point pipeline ─────────────────────────────────────────────

def analyze_point(
    images: List[Dict[str, Any]],
    seg_maps: List[np.ndarray],
    lat: float,
    lng: float,
    vlm_model: str = "qwen2.5-vl:7b",
) -> Dict[str, Any]:
    """
    Run storefront analysis across all images for one sample point.

    Args:
        images: List of gsv_fetcher image dicts ({base64_image, heading, ...}).
        seg_maps: Matching list of Mask2Former segmentation maps (numpy arrays).
                  Pass empty np.zeros((h,w)) if segmentation unavailable for a frame.
        lat, lng: Coordinates of the point.
        vlm_model: Preferred Ollama model.

    Returns: Aggregated demand summary dict.
    """
    all_records: List[Dict] = []

    for img, seg in zip(images, seg_maps):
        if not img.get("ok"):
            continue
        b64 = img.get("base64_image", "")
        if not b64:
            continue
        records = analyze_storefront(b64, seg, lat, lng, vlm_model)
        all_records.extend(records)

    return aggregate_point(all_records)
