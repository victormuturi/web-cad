"""
geometry_analyzer.py — Module 2, Phase 3: Street Geometry Analysis
====================================================================
Classifies each street segment by which logistics modes can physically use it.

Pipeline per sample point:
  1. Run DepthAnything-V2-Small on the forward-facing GSV frame.
  2. Extract a multi-row ground slice with perspective correction.
  3. Compute traversable road width in metres (calibrated).
  4. Optionally cross-check with OSMnx lane count data.
  5. Average width estimates across multiple bearings.
  6. Classify logistics mode from width + Mask2Former class signals.

Width calibration rationale
----------------------------
  Google Street View cameras sit at ≈2.4 m above ground, with a nominal
  horizontal FoV of 90°. At a road-surface distance d (m), one pixel
  represents (2 * d * tan(45°)) / image_width metres.

  We estimate d from the depth map's modal value in the road band and
  correct for camera height using basic trigonometry.
"""

import base64
import io
import math
import numpy as np
from typing import Dict, Any, List, Optional, Tuple

# ── Lazy-loaded global model ────────────────────────────────────────────────────
_depth_model   = None
_MODEL_NAME    = "depth-anything/Depth-Anything-V2-Small-hf"

# GSV camera parameters
_CAM_HEIGHT_M  = 2.4    # metres above road surface
_CAM_HFOV_DEG  = 90.0   # horizontal field of view


# ── Logistics mode definitions ──────────────────────────────────────────────────

LOGISTICS_MODE_MAP: Dict[str, Dict] = {
    "wide_arterial": {
        "label":       "Wide Arterial",
        "max_vehicle": "hgv",
        "color":       "#e74c3c",
        "description": "Suitable for heavy goods vehicles and freight trucks.",
    },
    "standard_twoway": {
        "label":       "Standard Two-Way",
        "max_vehicle": "van",
        "color":       "#e67e22",
        "description": "Van and light delivery vehicle access. Bidirectional.",
    },
    "narrow_oneway": {
        "label":       "Narrow One-Way",
        "max_vehicle": "cargo_bike",
        "color":       "#f1c40f",
        "description": "Restricted to cargo bikes and small vehicles.",
    },
    "pedestrian_priority": {
        "label":       "Pedestrian Priority",
        "max_vehicle": "hand_truck",
        "color":       "#2ecc71",
        "description": "Foot traffic dominant. Hand-truck delivery only.",
    },
    "constrained_parking": {
        "label":       "Parking-Constrained",
        "max_vehicle": "cargo_bike",
        "color":       "#9b59b6",
        "description": "Adequate width but heavily obstructed by parked vehicles.",
    },
}

# Mode ordering for downgrade logic (best → worst logistics access)
_MODE_ORDER = [
    "wide_arterial", "standard_twoway",
    "narrow_oneway", "constrained_parking", "pedestrian_priority",
]


# ── Depth model ─────────────────────────────────────────────────────────────────

def _get_depth_model():
    global _depth_model
    if _depth_model is not None:
        return _depth_model

    print(f"[Geometry] Loading {_MODEL_NAME}…")
    try:
        from transformers import pipeline as hf_pipeline
        _depth_model = hf_pipeline(
            "depth-estimation",
            model=_MODEL_NAME,
        )
        print("[Geometry] DepthAnything-V2-Small loaded.")
    except Exception as e:
        print(f"[Geometry] ERROR: could not load depth model — {e}")
        _depth_model = None

    return _depth_model


# ── Perspective-corrected width estimation ──────────────────────────────────────

def _decode_image(base64_image: str):
    """Decode base64 JPEG/PNG → PIL Image. Returns None on failure."""
    try:
        from PIL import Image as PImage
        if "," in base64_image:
            base64_image = base64_image.split(",")[1]
        img_bytes = base64.b64decode(base64_image)
        return PImage.open(io.BytesIO(img_bytes)).convert("RGB")
    except Exception as e:
        print(f"[Geometry] Image decode error: {e}")
        return None


def estimate_width_from_depth(
    base64_image: str,
) -> Dict[str, Any]:
    """
    Estimate road traversable width in metres from a single GSV frame.

    Algorithm:
    1. Run DepthAnything-V2 → relative depth map (larger = closer in V2 outputs).
    2. Identify ground-level rows (rows 55%–75% from top = road surface band).
    3. The modal depth bin in those rows corresponds to the road surface.
       Estimate physical depth d = calibrate(modal_depth, camera_height).
    4. Count pixels in 'road band' (within ±20% of modal depth).
    5. Width = (road_fraction * image_width_px) × (2 * d * tan(HFOV/2) / img_w).

    Returns:
        {width_m, confidence, road_fraction, est_depth_m, method}
    """
    model = _get_depth_model()
    if model is None:
        return {"width_m": 6.0, "confidence": 0.0, "method": "model_unavailable"}

    image = _decode_image(base64_image)
    if image is None:
        return {"width_m": 6.0, "confidence": 0.0, "method": "decode_error"}

    img_w, img_h = image.size

    try:
        depth_result = model(image)
        depth_map    = np.array(depth_result["depth"], dtype=np.float32)

        # Normalise → 0 = far, 1 = close  (DepthAnything-V2 raw: higher = closer)
        d_min, d_max = depth_map.min(), depth_map.max()
        if d_max <= d_min:
            return {"width_m": 6.0, "confidence": 0.1, "method": "degenerate_depth"}

        depth_norm = (depth_map - d_min) / (d_max - d_min)  # 0=far, 1=near

        # Ground-band rows  (55 – 75% from top)
        row_lo = int(img_h * 0.55)
        row_hi = int(img_h * 0.75)
        ground_band = depth_norm[row_lo:row_hi, :]  # shape (rows, cols)

        # Modal depth in ground band → most common depth = road surface
        hist, bin_edges = np.histogram(ground_band.ravel(), bins=50, range=(0.0, 1.0))
        modal_bin   = int(np.argmax(hist))
        modal_depth = float((bin_edges[modal_bin] + bin_edges[modal_bin + 1]) / 2)

        # Invert normalised depth to physical depth estimate.
        # DepthAnything-V2 is metric on indoor scenes; on outdoor we use a
        # linear calibration based on camera height.
        # At modal_depth ≈ 0.5 (mid-range) → estimated physical depth ≈ 8 m
        # Camera is at 2.4 m, road surface at 0 m → apparent distance ≈ 8-12 m.
        # We fit: d_physical = cam_h / tan(depression_angle)
        # where depression_angle ≈ (1 - modal_depth) * 30° (empirical).
        depression_deg = max(2.0, (1.0 - modal_depth) * 30.0)
        est_depth_m    = _CAM_HEIGHT_M / math.tan(math.radians(depression_deg))
        est_depth_m    = max(3.0, min(25.0, est_depth_m))  # clamp to realistic range

        # Road-pixel band: depth within ±15% of modal
        tol     = 0.15
        road_px = np.sum(
            (ground_band >= modal_depth - tol) &
            (ground_band <= modal_depth + tol),
            axis=1,  # sum across columns for each row
        )
        # Average road-pixel count across ground rows
        avg_road_cols  = float(np.mean(road_px))
        road_fraction  = avg_road_cols / img_w

        # Physical width calibration
        # At distance d with HFoV θ:  full_frame_width = 2 * d * tan(θ/2)
        full_frame_w_m = 2.0 * est_depth_m * math.tan(math.radians(_CAM_HFOV_DEG / 2))
        width_m        = road_fraction * full_frame_w_m

        # Confidence: peaks when road_fraction ≈ 0.4 (typical road)
        # Drops toward 0 when fraction is very low or very high (edge cases)
        confidence = 1.0 - abs(road_fraction - 0.40) * 2.2
        confidence = float(max(0.05, min(0.95, confidence)))

        print(
            f"[Geometry] depth_modal={modal_depth:.2f} est_dist={est_depth_m:.1f}m "
            f"road_frac={road_fraction:.2f} → width={width_m:.1f}m conf={confidence:.2f}"
        )

        return {
            "width_m":        round(width_m, 1),
            "confidence":     round(confidence, 3),
            "road_fraction":  round(road_fraction, 3),
            "est_depth_m":    round(est_depth_m, 1),
            "modal_depth":    round(modal_depth, 3),
            "method":         "depth_anything_v2_perspective",
        }

    except Exception as e:
        print(f"[Geometry] Depth estimation error: {e}")
        import traceback; traceback.print_exc()
        return {"width_m": 6.0, "confidence": 0.0, "method": "error"}


def multi_bearing_width_estimate(
    images: List[Dict[str, Any]],
    forward_headings: Optional[List[int]] = None,
) -> Dict[str, Any]:
    """
    Average width estimates across multiple GSV images of the same point.

    Only uses images whose heading is roughly forward/backward along the road
    (not perpendicular), because side-facing images give misleading width readings.

    Args:
        images:           List of gsv_fetcher image dicts ({base64_image, heading}).
        forward_headings: List of headings considered "forward-ish".
                          If None, use all images but weight by inferred quality.

    Returns merged dict: {width_m, confidence, sample_count, all_estimates}
    """
    estimates = []
    for img in images:
        if not img.get("ok"):
            continue
        b64 = img.get("base64_image", "")
        if not b64:
            continue
        est = estimate_width_from_depth(b64)
        est["heading"] = img.get("heading", 0)
        estimates.append(est)

    if not estimates:
        return {"width_m": 6.0, "confidence": 0.0, "sample_count": 0}

    # Weighted average (weight = confidence)
    total_weight = sum(e["confidence"] for e in estimates)
    if total_weight == 0:
        avg_width = 6.0
        avg_conf  = 0.0
    else:
        avg_width = sum(e["width_m"] * e["confidence"] for e in estimates) / total_weight
        avg_conf  = total_weight / len(estimates)  # mean confidence

    return {
        "width_m":      round(avg_width, 1),
        "confidence":   round(avg_conf, 3),
        "sample_count": len(estimates),
        "all_estimates": estimates,
    }


# ── OSMnx lane count cross-check ────────────────────────────────────────────────

def osmnx_lane_width(lat: float, lng: float, radius_m: float = 25.0) -> Optional[float]:
    """
    Fetch nearest road from OSMnx and estimate width from lane count.
    Returns estimated width in metres, or None if unavailable.

    Standard lane widths (AASHTO):
      1 lane:    3.0 m
      2 lanes:   6.5 m
      4 lanes:  13.0 m
    """
    try:
        import osmnx as ox
        G = ox.graph_from_point((lat, lng), dist=radius_m, network_type="drive", retain_all=False)
        if not G.edges:
            return None

        # Find nearest edge
        nearest = ox.nearest_edges(G, lng, lat)
        edge_data = G.edges[nearest]

        lanes = edge_data.get("lanes", None)
        if lanes is None:
            # Check for oneway and infer
            oneway = edge_data.get("oneway", False)
            lanes  = 1 if oneway else 2
        else:
            if isinstance(lanes, list):
                lanes = max(int(l) for l in lanes if str(l).isdigit())
            else:
                lanes = int(lanes)

        # Width per lane: mix of road type and lane count
        highway = edge_data.get("highway", "residential")
        if isinstance(highway, list):
            highway = highway[0]

        lane_w = 3.5 if "primary" in highway or "secondary" in highway else 3.0
        return round(lanes * lane_w, 1)

    except Exception as e:
        print(f"[Geometry] OSMnx lane check failed: {e}")
        return None


# ── Street mode classification ──────────────────────────────────────────────────

def classify_street_typology(
    width_m: float,
    seg_classes: Dict[str, Any],
    depth_confidence: float = 1.0,
    osmnx_width_m: Optional[float] = None,
) -> Dict[str, Any]:
    """
    Determine logistics mode from width + segmentation signals.

    Args:
        width_m:         Depth-estimated traversable width.
        seg_classes:     Mask2Former class % dict {class_name: {percentage: ...}}.
        depth_confidence: 0–1 confidence from depth estimator.
        osmnx_width_m:   Optional OSMnx lane-based width estimate.

    Returns logistics mode dict including label, max_vehicle, color and signals.
    """
    # Blend depth estimate with OSMnx if available (weighted by confidence)
    if osmnx_width_m is not None and depth_confidence > 0:
        osmnx_weight  = 0.4
        depth_weight  = depth_confidence * 0.6
        total_w       = osmnx_weight + depth_weight
        blended_width = (width_m * depth_weight + osmnx_width_m * osmnx_weight) / total_w
    else:
        blended_width = width_m

    def pct(name: str) -> float:
        return float(seg_classes.get(name, {}).get("percentage", 0))

    road_pct      = pct("road")
    sidewalk_pct  = pct("sidewalk")
    car_pct       = pct("car")        # parked vehicles
    person_pct    = pct("person")
    building_pct  = pct("building")

    parking_heavy = car_pct > 8.0     # >8% of frame = significant obstruction
    ped_dominant  = person_pct > 5.0  # high foot-traffic signal

    # Width-based primary classification
    if blended_width > 11.0:
        mode = "wide_arterial"
    elif blended_width > 6.5:
        mode = "standard_twoway"
    elif blended_width > 3.5:
        mode = "narrow_oneway"
    else:
        mode = "pedestrian_priority"

    # Downgrade for heavy parking obstruction
    if parking_heavy and mode in ("wide_arterial", "standard_twoway"):
        mode = "constrained_parking"

    # Downgrade for strong pedestrian dominance at narrow widths
    if ped_dominant and mode in ("narrow_oneway", "constrained_parking"):
        mode = "pedestrian_priority"

    info = LOGISTICS_MODE_MAP[mode].copy()
    info.update({
        "mode":               mode,
        "width_m":            round(blended_width, 1),
        "width_depth_m":      round(width_m, 1),
        "width_osmnx_m":      osmnx_width_m,
        "width_confidence":   round(depth_confidence, 3),
        "has_sidewalk":       sidewalk_pct > 3.0,
        "parking_obstruction": parking_heavy,
        "pedestrian_activity": ped_dominant,
        "road_visibility_pct": round(road_pct, 1),
        "car_pct":            round(car_pct, 1),
        "person_pct":         round(person_pct, 1),
    })
    return info


# ── Per-segment full pipeline ───────────────────────────────────────────────────

def analyze_segment_geometry(
    base64_image_left: str,
    base64_image_right: str,
    seg_classes: Dict[str, Any],
    lat: float,
    lng: float,
    bearing: float = 0.0,
) -> Dict[str, Any]:
    """
    Phase 3 pipeline for a single street segment using two side-facing images.

    Uses left-facing image as primary (faces into traffic direction on US streets).
    Falls back to right-facing if left unavailable.
    Runs OSMnx cross-check to improve width accuracy.
    """
    depth_img = base64_image_left or base64_image_right
    if not depth_img:
        return {
            "lat": lat, "lng": lng, "bearing": bearing,
            "mode": "standard_twoway",
            "label": "Standard Two-Way",
            "error": "no_image",
        }

    depth_result  = estimate_width_from_depth(depth_img)
    osmnx_width   = osmnx_lane_width(lat, lng)
    typology      = classify_street_typology(
        depth_result["width_m"],
        seg_classes,
        depth_result.get("confidence", 0.5),
        osmnx_width,
    )

    return {
        "lat":          lat,
        "lng":          lng,
        "bearing":      bearing,
        "depth_method": depth_result.get("method"),
        **typology,
    }


def analyze_point_geometry(
    images: List[Dict[str, Any]],
    seg_maps_per_image: List[Dict[str, Any]],
    lat: float,
    lng: float,
    primary_bearing: float = 0.0,
) -> Dict[str, Any]:
    """
    Full Phase 3 pipeline for one sample point using all available images.

    Args:
        images:             List of gsv_fetcher dicts ({base64_image, heading, ok}).
        seg_maps_per_image: List of Mask2Former class % dicts, one per image.
        lat, lng:           Coordinates.
        primary_bearing:    Road direction bearing (from sample_points.py).

    Returns: Merged geometry record with averaged width and consensus mode.
    """
    # Forward / backward headings carry road-width information.
    # Side headings (±90°) see building facades → less useful for width.
    fwd = int(primary_bearing) % 360
    bwd = (fwd + 180) % 360

    def is_along_road(h: int) -> bool:
        """True if heading faces roughly along (not across) the road."""
        diff = abs((h - fwd + 180) % 360 - 180)
        return diff < 50 or diff > 130  # within ±50° of forward or backward

    road_images     = [img for img in images if is_along_road(img.get("heading", 0))]
    side_images     = [img for img in images if not is_along_road(img.get("heading", 0))]
    # Use road-facing images for width; fall back to all if none available
    width_images    = road_images if road_images else images

    width_result    = multi_bearing_width_estimate(width_images)
    osmnx_width     = osmnx_lane_width(lat, lng)

    # Aggregate seg_classes across all images (mean of percentages)
    merged_seg: Dict[str, Any] = {}
    valid_seg   = [s for s in seg_maps_per_image if s]
    if valid_seg:
        all_keys = set(k for s in valid_seg for k in s)
        for k in all_keys:
            vals = [float(s.get(k, {}).get("percentage", 0)) for s in valid_seg]
            merged_seg[k] = {"percentage": round(sum(vals) / len(vals), 2)}

    typology = classify_street_typology(
        width_result["width_m"],
        merged_seg,
        width_result["confidence"],
        osmnx_width,
    )

    result = {
        "lat":               lat,
        "lng":               lng,
        "bearing":           primary_bearing,
        "depth_sample_count": width_result.get("sample_count", 0),
        "depth_method":      "multi_bearing_average",
        **typology,
    }
    return result
