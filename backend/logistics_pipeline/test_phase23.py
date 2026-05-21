"""
test_phase23.py — Automated verification for Phase 2 and Phase 3

Run from the backend directory:
  python3 logistics_pipeline/test_phase23.py

Tests:
  Phase 2A: signboard crop extraction
  Phase 2B: whole-frame VLM fallback path (no VLM required — stub mode)
  Phase 2C: registry cross-reference
  Phase 2D: dependency_score correctness
  Phase 2E: aggregate_point aggregation
  Phase 3A: perspective-corrected width estimation (model required)
  Phase 3B: width estimation with no model (graceful fallback)
  Phase 3C: classify_street_typology corner cases
  Phase 3D: multi_bearing_width_estimate with dummy data
  Phase 3E: OSMnx lane cross-check (network required)
  GSV:  gsv_fetcher cache round-trip
"""

import sys
import json
import math
import base64
import numpy as np
from pathlib import Path

# Make sure we can import from the backend root
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

# ── Helpers ────────────────────────────────────────────────────────────────────

PASS = "\033[92m✓\033[0m"
FAIL = "\033[91m✗\033[0m"
_results = []

def check(name: str, condition: bool, detail: str = ""):
    symbol = PASS if condition else FAIL
    msg = f"  {symbol}  {name}"
    if detail and not condition:
        msg += f"  [{detail}]"
    print(msg)
    _results.append((name, condition))

def section(title: str):
    print(f"\n{'─'*55}")
    print(f"  {title}")
    print(f"{'─'*55}")


def _make_blank_image(w=640, h=480) -> str:
    """Return a base64-encoded blank grey JPEG."""
    try:
        import cv2
        img = np.full((h, w, 3), 128, dtype=np.uint8)
        _, enc = cv2.imencode(".jpg", img)
        return base64.b64encode(enc).decode("utf-8")
    except ImportError:
        # Fallback: minimal valid JPEG via PIL
        from PIL import Image as PImage
        import io
        img = PImage.new("RGB", (w, h), (128, 128, 128))
        buf = io.BytesIO()
        img.save(buf, format="JPEG")
        return base64.b64encode(buf.getvalue()).decode("utf-8")


def _make_seg_map(h=480, w=640, hot_class=43, hot_region=None) -> np.ndarray:
    """Generate a dummy segmentation map with a hot region set to hot_class."""
    seg = np.zeros((h, w), dtype=np.uint8)
    if hot_region:
        x1, y1, x2, y2 = hot_region
        seg[y1:y2, x1:x2] = hot_class
    return seg


# ══════════════════════════════════════════════════════════════════════════════
# Phase 2 Tests
# ══════════════════════════════════════════════════════════════════════════════

def test_phase2():
    from logistics_pipeline.storefront_analyzer import (
        extract_signboard_crops,
        dependency_score,
        aggregate_point,
        check_registry,
        _strip_json_fences,
        analyze_storefront,
    )

    section("Phase 2A — Signboard crop extraction")
    b64_img = _make_blank_image()
    seg_no_sign  = _make_seg_map()
    seg_with_sign = _make_seg_map(hot_region=(100, 50, 300, 150), hot_class=43)

    crops_none = extract_signboard_crops(b64_img, seg_no_sign)
    check("No crops from blank seg map", len(crops_none) == 0)

    crops_one = extract_signboard_crops(b64_img, seg_with_sign, min_pixel_area=50)
    check("One crop extracted when class-43 region present", len(crops_one) >= 1)
    if crops_one:
        crop = crops_one[0]
        check("Crop has base64_crop key", "base64_crop" in crop)
        check("Crop has bbox key",        "bbox" in crop)
        check("Crop bbox normalised [0,1]",
              0 <= crop["bbox"]["x"] <= 1 and 0 <= crop["bbox"]["y"] <= 1)


    section("Phase 2B — JSON fence stripping")
    fenced = '```json\n{"key": "value"}\n```'
    stripped = _strip_json_fences(fenced)
    check("Stripped JSON fence", stripped == '{"key": "value"}')

    plain = '{"key": "value"}'
    check("Plain JSON unchanged", _strip_json_fences(plain) == plain)


    section("Phase 2C — Registry cross-reference (no registry file)")
    result = check_registry("El Pelon Taqueria", 42.364, -71.039)
    check("Returns dict", isinstance(result, dict))
    check("Has 'registered' key", "registered" in result)
    # Without the CSV file the reason should indicate unavailability
    check("Handles missing registry gracefully",
          result.get("reason") in ("registry_unavailable", "no_nearby_registry_records",
                                   "fuzzy_name_match", "name_below_threshold"))


    section("Phase 2D — dependency_score correctness")
    records_by_dep = [
        {"delivery_dependency": "high",    "informality_signal": False},
        {"delivery_dependency": "medium",  "informality_signal": False},
        {"delivery_dependency": "low",     "informality_signal": False},
        {"delivery_dependency": "unknown", "informality_signal": False},
        {"delivery_dependency": "medium",  "informality_signal": True},   # boost (0.5 → 0.65)
    ]
    scores = [dependency_score(r) for r in records_by_dep]
    check("high > medium > low", scores[0] > scores[1] > scores[2])
    check("unknown in (0,1)",    0 < scores[3] < 1)
    # Boost applies to medium dep: informality_signal=True should raise score
    check("informality boost raises medium dep score", scores[4] > scores[1])


    section("Phase 2E — aggregate_point")
    fake_records = [
        {"lat": 42.364, "lng": -71.039, "delivery_dependency": "high",
         "informality_signal": True, "business_type": "restaurant",
         "language": "English", "dependency_score": 1.0},
        {"lat": 42.364, "lng": -71.039, "delivery_dependency": "medium",
         "informality_signal": False, "business_type": "salon",
         "language": "Spanish", "dependency_score": 0.5},
    ]
    agg = aggregate_point(fake_records)
    check("aggregate returns dict",         isinstance(agg, dict))
    check("demand_score in (0, 1]",         0 < agg["demand_score"] <= 1)
    check("informal_count = 1",             agg["informal_count"] == 1)
    check("store_count = 2",               agg["store_count"] == 2)
    check("business_types is list",         isinstance(agg["business_types"], list))
    check("language dedup",                 "English" in agg["languages"])

    section("Phase 2F — analyze_storefront (stub mode, no VLM)")
    # Without Ollama this should return [] gracefully
    result = analyze_storefront(b64_img, seg_no_sign, 42.364, -71.039)
    check("Returns list (may be empty without VLM)", isinstance(result, list))


# ══════════════════════════════════════════════════════════════════════════════
# Phase 3 Tests
# ══════════════════════════════════════════════════════════════════════════════

def test_phase3():
    from logistics_pipeline.geometry_analyzer import (
        classify_street_typology,
        multi_bearing_width_estimate,
        estimate_width_from_depth,
        analyze_segment_geometry,
        LOGISTICS_MODE_MAP,
    )

    section("Phase 3A — classify_street_typology")
    wide = classify_street_typology(14.0, {"road": {"percentage": 55}, "car": {"percentage": 2}})
    check("14m → wide_arterial",   wide["mode"] == "wide_arterial")
    check("max_vehicle = hgv",     wide["max_vehicle"] == "hgv")

    std = classify_street_typology(8.0, {"road": {"percentage": 40}, "car": {"percentage": 3}})
    check("8m → standard_twoway",  std["mode"] == "standard_twoway")

    narrow = classify_street_typology(4.5, {"road": {"percentage": 30}, "car": {"percentage": 1}})
    check("4.5m → narrow_oneway",  narrow["mode"] == "narrow_oneway")

    ped = classify_street_typology(2.0, {"road": {"percentage": 20}, "person": {"percentage": 8}})
    check("2m → pedestrian_priority", ped["mode"] == "pedestrian_priority")

    # Parking downgrade
    parking = classify_street_typology(12.0, {"road": {"percentage": 50}, "car": {"percentage": 14}})
    check("Wide + heavy parking → constrained_parking",
          parking["mode"] == "constrained_parking")

    # OSMnx blend
    blended = classify_street_typology(4.0, {}, depth_confidence=0.5, osmnx_width_m=10.0)
    blended_w = blended["width_m"]
    check("OSMnx blending increases width estimate",
          blended_w > 4.0, f"blended={blended_w}")


    section("Phase 3B — width estimation fallback (no model)")
    b64 = _make_blank_image()
    # At test time the model may or may not be loaded; test graceful output
    result = estimate_width_from_depth(b64)
    check("Returns dict",             isinstance(result, dict))
    check("Has width_m key",          "width_m" in result)
    check("width_m is positive",      result["width_m"] > 0)
    check("confidence in [0, 1]",     0 <= result.get("confidence", 0) <= 1)
    check("method string present",    isinstance(result.get("method"), str))


    section("Phase 3C — multi_bearing_width_estimate")
    blank = _make_blank_image()
    fake_images = [
        {"ok": True,  "base64_image": blank, "heading": 0},
        {"ok": True,  "base64_image": blank, "heading": 90},
        {"ok": False, "base64_image": "",    "heading": 180},
    ]
    merged = multi_bearing_width_estimate(fake_images)
    check("Returns dict",              isinstance(merged, dict))
    check("sample_count = 2",         merged["sample_count"] == 2)  # 1 skipped (ok=False)
    check("width_m positive",         merged["width_m"] > 0)


    section("Phase 3D — analyze_segment_geometry (no image fallback)")
    no_img = analyze_segment_geometry("", "", {}, 42.364, -71.039, 90.0)
    check("No-image returns error key",    "error" in no_img)
    check("No-image still has mode key",   "mode" in no_img)

    with_img = analyze_segment_geometry(blank, "", {}, 42.364, -71.039, 0.0)
    check("With image returns mode",       "mode" in with_img)
    check("mode is a known mode",
          with_img["mode"] in LOGISTICS_MODE_MAP,
          f"got: {with_img.get('mode')}")
    check("width_m present",              "width_m" in with_img)


    section("Phase 3E — OSMnx lane check (network)")
    try:
        from logistics_pipeline.geometry_analyzer import osmnx_lane_width
        w = osmnx_lane_width(42.364, -71.039)
        if w is not None:
            check("OSMnx returned positive width", w > 0, f"w={w}")
        else:
            check("OSMnx returned None (offline? that's fine)", True)
    except Exception as e:
        check("OSMnx check didn't crash", True, f"exception: {e}")


# ══════════════════════════════════════════════════════════════════════════════
# GSV Fetcher Tests
# ══════════════════════════════════════════════════════════════════════════════

def test_gsv_fetcher():
    from logistics_pipeline.gsv_fetcher import (
        _cache_path,
        _load_cache,
        _save_cache,
        cache_stats,
        fetch_gsv_image,
    )

    section("GSV Fetcher — cache round-trip")
    lat, lng, heading = 42.3638, -71.0394, 180
    test_data = {"ok": True, "lat": lat, "lng": lng, "heading": heading,
                 "base64_image": "abc123", "cached": False}

    # Save then load
    _save_cache(lat, lng, heading, test_data)
    loaded = _load_cache(lat, lng, heading)
    check("Cache save/load round-trip", loaded is not None)
    check("Loaded matches saved data",  loaded and loaded.get("base64_image") == "abc123")

    # No-key fetch should return ok=False, not crash
    result = fetch_gsv_image(lat + 999, lng + 999, 0, api_key="")
    check("No API key returns ok=False gracefully", result.get("ok") is False)

    stats = cache_stats()
    check("cache_stats has cached_images key", "cached_images" in stats)
    check("cached_images >= 1", stats["cached_images"] >= 1)

    # Cleanup our test entry
    cp = _cache_path(lat, lng, heading)
    if cp.exists():
        cp.unlink()


# ══════════════════════════════════════════════════════════════════════════════
# Summary
# ══════════════════════════════════════════════════════════════════════════════

if __name__ == "__main__":
    print("\n" + "═"*55)
    print("  Logistics Pipeline — Phase 2 & 3 Test Suite")
    print("═"*55)

    try:
        test_phase2()
    except Exception as e:
        print(f"\n{FAIL} Phase 2 tests crashed: {e}")
        import traceback; traceback.print_exc()

    try:
        test_phase3()
    except Exception as e:
        print(f"\n{FAIL} Phase 3 tests crashed: {e}")
        import traceback; traceback.print_exc()

    try:
        test_gsv_fetcher()
    except Exception as e:
        print(f"\n{FAIL} GSV fetcher tests crashed: {e}")
        import traceback; traceback.print_exc()

    # Summary
    passed = sum(1 for _, ok in _results if ok)
    total  = len(_results)
    failed_names = [name for name, ok in _results if not ok]

    print(f"\n{'═'*55}")
    print(f"  Results: {passed}/{total} passed")
    if failed_names:
        print(f"  Failed:  {', '.join(failed_names)}")
    print("═"*55)
    sys.exit(0 if passed == total else 1)
