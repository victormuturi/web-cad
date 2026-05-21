"""
gap_analyzer.py — Demand vs Access Gap Scoring
================================================
Combines Module 1 (storefront demand) and Module 2 (street geometry access)
to identify locations where logistics need exceeds physical access capacity.

Hub aggregation uses DBSCAN spatial clustering instead of radius scoring,
which prevents false merges across unrelated locations and handles genuine
clusters that span a radius boundary.

Requires: scikit-learn (for DBSCAN)
"""

import math
from typing import List, Dict, Any

import numpy as np

try:
    from sklearn.cluster import DBSCAN
    _HAS_SKLEARN = True
except ImportError:
    _HAS_SKLEARN = False
    print("[GapAnalyzer] WARNING: scikit-learn not installed. Using radius fallback.")

from logistics_pipeline.storefront_analyzer import dependency_score


# ── Capacity map  ─────────────────────────────────────────────────────────────

MODE_CAPACITY = {
    "wide_arterial":       1.00,
    "standard_twoway":     0.70,
    "narrow_oneway":       0.40,
    "constrained_parking": 0.35,
    "pedestrian_priority": 0.10,
}


# ── Gap scoring ───────────────────────────────────────────────────────────────

def compute_logistics_gaps(
    storefronts: List[Dict[str, Any]],
    street_segments: List[Dict[str, Any]],
    influence_radius_m: float = 60.0,
    min_gap_score: float = 1.2,
) -> List[Dict[str, Any]]:
    """
    For each street segment, compute a Logistics Gap Score:

        gap_score = demand_pressure / access_capacity

    Gap > 1.0 means more logistics demand than the street can serve formally.
    These locations are where informal logistics activity is most likely.

    Returns a list of gap zone records, sorted by gap_score descending.
    """
    gaps = []

    for seg in street_segments:
        # Demand: weighted sum of storefront dependency within influence radius
        nearby = [
            s for s in storefronts
            if _haversine_m(seg["lat"], seg["lng"], s["lat"], s["lng"]) <= influence_radius_m
        ]
        if not nearby:
            continue

        demand = sum(dependency_score(s) for s in nearby)

        # Add informality boost: unregistered businesses have higher informal pressure
        informality_boost = sum(
            0.3 for s in nearby if s.get("informality_signal", False)
        )
        demand += informality_boost

        capacity = MODE_CAPACITY.get(seg.get("logistics_mode", "standard_twoway"), 0.7)
        gap_score = demand / max(capacity, 0.01)

        if gap_score < min_gap_score:
            continue

        severity = "critical" if gap_score > 4.0 else "high" if gap_score > 2.5 else "medium"

        # Surface the specific storefront types driving the score
        high_dep = [s["business_type"] for s in nearby if s.get("delivery_dependency") == "high"]
        informal = [s["business_name"] for s in nearby if s.get("informality_signal")]

        gaps.append({
            "lat": seg["lat"],
            "lng": seg["lng"],
            "gap_score": round(gap_score, 2),
            "demand_pressure": round(demand, 2),
            "access_capacity": capacity,
            "logistics_mode": seg.get("logistics_mode", "unknown"),
            "typology_label": seg.get("label", ""),
            "width_m": seg.get("width_m"),
            "nearby_businesses": len(nearby),
            "high_dependency_types": list(set(high_dep)),
            "informal_count": len(informal),
            "severity": severity,
        })

    return sorted(gaps, key=lambda x: x["gap_score"], reverse=True)


# ── Hub clustering ─────────────────────────────────────────────────────────────

def cluster_into_hubs(
    detections: List[Dict[str, Any]],
    cluster_radius_m: float = 30.0,
    min_detections: int = 2,
) -> List[Dict[str, Any]]:
    """
    Cluster detections into logistics hubs using DBSCAN.
    Replaces the previous radius-based scoring which could merge unrelated points
    or miss genuine clusters spanning a radius boundary.

    Args:
        detections:       List of {lat, lng, delivery_dependency, confidence, ...}.
        cluster_radius_m: Max distance between cluster members (metres).
        min_detections:   Minimum points to form a cluster (not noise).

    Returns:
        List of hub records with centroid, confidence, and member count.
    """
    if not detections:
        return []

    coords = np.array([[d["lat"], d["lng"]] for d in detections])

    if _HAS_SKLEARN:
        # DBSCAN with haversine metric expects radian coordinates
        coords_rad = np.radians(coords)
        eps_rad = cluster_radius_m / 6_371_000  # earth radius in metres

        clusterer = DBSCAN(
            eps=eps_rad,
            min_samples=min_detections,
            algorithm="ball_tree",
            metric="haversine",
        )
        labels = clusterer.fit_predict(coords_rad)
    else:
        # Fallback: simple radius grouping (original behaviour)
        labels = _radius_cluster_fallback(coords, cluster_radius_m, min_detections)

    hubs = []
    unique_labels = set(labels)
    unique_labels.discard(-1)  # noise points

    for cluster_id in unique_labels:
        mask = labels == cluster_id
        members = [d for d, m in zip(detections, mask) if m]

        centroid_lat = float(np.mean([m["lat"] for m in members]))
        centroid_lng = float(np.mean([m["lng"] for m in members]))

        dep_scores = [dependency_score(m) for m in members]
        avg_confidence = float(np.mean([m.get("confidence", 0.5) for m in members]))
        avg_dependency = float(np.mean(dep_scores))

        # Most common business type
        types = [m.get("business_type", "unknown") for m in members]
        dominant_type = max(set(types), key=types.count)

        informal_count = sum(1 for m in members if m.get("informality_signal", False))

        hubs.append({
            "lat": centroid_lat,
            "lng": centroid_lng,
            "member_count": len(members),
            "avg_dependency_score": round(avg_dependency, 2),
            "avg_confidence": round(avg_confidence, 2),
            "dominant_type": dominant_type,
            "informal_count": informal_count,
            "informality_ratio": round(informal_count / max(len(members), 1), 2),
            "hub_score": round(avg_dependency * len(members), 2),
        })

    hubs.sort(key=lambda h: h["hub_score"], reverse=True)
    print(f"[GapAnalyzer] {len(detections)} detections → {len(hubs)} hubs.")
    return hubs


# ── Helpers ────────────────────────────────────────────────────────────────────

def _haversine_m(lat1, lng1, lat2, lng2) -> float:
    R = 6_371_000
    φ1, φ2 = math.radians(lat1), math.radians(lat2)
    dφ = math.radians(lat2 - lat1)
    dλ = math.radians(lng2 - lng1)
    a = math.sin(dφ / 2) ** 2 + math.cos(φ1) * math.cos(φ2) * math.sin(dλ / 2) ** 2
    return 2 * R * math.asin(math.sqrt(a))


def _radius_cluster_fallback(
    coords: np.ndarray, radius_m: float, min_pts: int
) -> np.ndarray:
    """Naive O(n²) radius grouping fallback when sklearn unavailable."""
    labels = np.full(len(coords), -1, dtype=int)
    cluster_id = 0
    for i, (lat, lng) in enumerate(coords):
        if labels[i] != -1:
            continue
        dists = [
            _haversine_m(lat, lng, coords[j][0], coords[j][1])
            for j in range(len(coords))
        ]
        neighbours = [j for j, d in enumerate(dists) if d <= radius_m]
        if len(neighbours) >= min_pts:
            for j in neighbours:
                labels[j] = cluster_id
            cluster_id += 1
    return labels
