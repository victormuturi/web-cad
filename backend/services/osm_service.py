"""
services/osm_service.py
=======================
WebCAD — Unified OSM / Overpass access layer (Phase 3).

Policy:
  - Only this file is allowed to call OSMnx or the Overpass API directly.
  - All modules import from osm_service — never call ox or requests themselves.
  - Street networks use the disk-cached OSMnx LRU (survives restarts).
  - POI queries use OSMnx features_from_point (also disk-cached via ox.settings).
  - Raw Overpass HTTP is reserved for queries OSMnx cannot handle (e.g. 'is_in').

Site-specific wrappers are defined here but accept generic parameters.
Boston-specific constants (BBOX, POI_PRESETS) are passed by callers via SiteConfig.
"""

import os
from functools import lru_cache
from typing import List, Dict, Any, Optional, Tuple

import osmnx as ox

# ── OSMnx disk cache ──────────────────────────────────────────────────────────
_CACHE_DIR = os.path.join(os.path.dirname(__file__), "..", ".osmnx_cache")
ox.settings.use_cache = True
ox.settings.cache_folder = _CACHE_DIR
ox.settings.timeout = 120
ox.settings.requests_timeout = 130

_OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]

import requests


# ── Street Network ────────────────────────────────────────────────────────────

@lru_cache(maxsize=64)
def get_street_graph(lat: float, lng: float, dist_m: int,
                     network_type: str = "drive"):
    """
    Disk-cached OSMnx street graph.
    Rounds lat/lng/dist for maximum cache-hit rate across nearby sites.
    Returns (G_raw, G_projected, origin_node).
    """
    f_lat = round(lat, 2)
    f_lng = round(lng, 2)
    f_dist = ((dist_m + 249) // 250) * 250
    fetch_dist = f_dist + 200

    print(f"[OSMService] Network graph {lat},{lng} ({dist_m}m) → key {f_lat},{f_lng} ({f_dist}m)")

    last_err = None
    for endpoint in _OVERPASS_ENDPOINTS:
        try:
            ox.settings.overpass_url = endpoint
            G = ox.graph_from_point(
                (f_lat, f_lng), dist=fetch_dist,
                network_type=network_type, simplify=True
            )
            G_proj = ox.project_graph(G)
            origin_node = ox.distance.nearest_nodes(G, X=lng, Y=lat)
            print(f"[OSMService] ✅ Graph via {endpoint}")
            return G, G_proj, origin_node
        except Exception as e:
            last_err = e
            print(f"[OSMService] ⚠️ {endpoint} failed: {e}")

    raise RuntimeError(f"[OSMService] All Overpass endpoints failed: {last_err}")


# ── POI Queries ───────────────────────────────────────────────────────────────

def get_pois(lat: float, lng: float, radius_m: float,
             tags: Dict[str, Any]) -> List[Dict]:
    """
    Fetch POIs from OSMnx features_from_point.
    Returns a list of dicts with {name, type, lat, lng, osm_id}.
    """
    import pandas as pd

    def _features_from_point(point, tags, dist):
        if hasattr(ox, 'features') and hasattr(ox.features, 'from_point'):
            return ox.features.from_point(point, tags, dist=dist)
        if hasattr(ox, 'features_from_point'):
            return ox.features_from_point(point, tags, dist=dist)
        return ox.geometries_from_point(point, tags, dist=dist)

    try:
        gdf = _features_from_point((lat, lng), tags, dist=int(radius_m))
        results = []
        for idx, row in gdf.iterrows():
            geom = row.geometry
            if hasattr(geom, 'centroid'):
                pt = geom.centroid
                p_lat, p_lng = pt.y, pt.x
            else:
                p_lat, p_lng = lat, lng
            results.append({
                "osm_id": str(idx[-1]) if isinstance(idx, tuple) else str(idx),
                "name": row.get("name", "Unknown"),
                "type": _extract_type(row),
                "lat": p_lat,
                "lng": p_lng,
            })
        return results
    except Exception as e:
        print(f"[OSMService] get_pois error: {e}")
        return []


def _extract_type(row) -> str:
    for tag in ["amenity", "shop", "leisure", "tourism", "office", "landuse"]:
        val = row.get(tag)
        if val and str(val) != "nan":
            return str(val)
    return "other"


# ── Edge Softness Data ────────────────────────────────────────────────────────

def get_edge_softness_data(lat: float, lng: float, radius_m: float) -> Dict:
    """
    Fetches OSM elements used for edge softness analysis:
    - Waterways (rivers, streams, canals)
    - Parks and green space (leisure=park, landuse=grass)
    - Hard barriers (walls, fences, embankments)

    Replaces raw Overpass HTTP calls scattered in porosity_service.py.
    """
    results: Dict[str, List] = {"waterways": [], "green_space": [], "barriers": []}

    # Waterways
    try:
        gdf = _features_from_point_safe(
            (lat, lng), {"waterway": True}, dist=int(radius_m))
        for _, row in gdf.iterrows():
            geom = row.geometry
            if geom:
                results["waterways"].append({
                    "type": row.get("waterway", "waterway"),
                    "coords": _geom_to_coords(geom)
                })
    except Exception as e:
        print(f"[OSMService] Waterway fetch error (non-fatal): {e}")

    # Green space
    try:
        gdf = _features_from_point_safe(
            (lat, lng), {"leisure": ["park", "garden"], "landuse": ["grass", "meadow"]},
            dist=int(radius_m))
        for _, row in gdf.iterrows():
            results["green_space"].append({
                "type": row.get("leisure") or row.get("landuse", "green"),
                "coords": _geom_to_coords(row.geometry),
            })
    except Exception as e:
        print(f"[OSMService] Green space fetch error (non-fatal): {e}")

    # Barriers
    try:
        gdf = _features_from_point_safe(
            (lat, lng), {"barrier": True}, dist=int(radius_m))
        for _, row in gdf.iterrows():
            results["barriers"].append({
                "type": row.get("barrier", "barrier"),
                "coords": _geom_to_coords(row.geometry),
            })
    except Exception as e:
        print(f"[OSMService] Barrier fetch error (non-fatal): {e}")

    return results


# ── Overpass 'is_in' (admin boundaries) ──────────────────────────────────────

def get_admin_boundaries(lat: float, lng: float) -> List[Dict]:
    """
    Returns administrative boundaries containing a point using Overpass 'is_in'.
    This is the only place raw Overpass HTTP should be called.
    """
    query = f"""
    [out:json];
    is_in({lat},{lng})->.a;
    rel(pivot.a)[boundary=administrative];
    out tags;
    """
    last_err = None
    for endpoint in _OVERPASS_ENDPOINTS:
        try:
            resp = requests.get(endpoint, params={"data": query}, timeout=35)
            if resp.status_code == 200:
                data = resp.json()
                elements = data.get("elements", [])
                print(f"[OSMService] Admin boundaries: {len(elements)} via {endpoint}")
                return elements
        except Exception as e:
            last_err = e
            print(f"[OSMService] Overpass is_in failed via {endpoint}: {e}")
    print(f"[OSMService] Admin boundary lookup failed: {last_err}")
    return []


# ── Helpers ───────────────────────────────────────────────────────────────────

def _features_from_point_safe(point, tags, dist):
    if hasattr(ox, 'features') and hasattr(ox.features, 'from_point'):
        return ox.features.from_point(point, tags, dist=dist)
    if hasattr(ox, 'features_from_point'):
        return ox.features_from_point(point, tags, dist=dist)
    return ox.geometries_from_point(point, tags, dist=dist)


def _geom_to_coords(geom) -> List[Dict]:
    """Convert any Shapely geometry to a list of {lat, lng} dicts."""
    try:
        if geom is None:
            return []
        if geom.geom_type == "Point":
            return [{"lat": geom.y, "lng": geom.x}]
        if geom.geom_type in ("LineString", "LinearRing"):
            return [{"lat": y, "lng": x} for x, y in geom.coords]
        if geom.geom_type == "Polygon":
            return [{"lat": y, "lng": x} for x, y in geom.exterior.coords]
        if geom.geom_type in ("MultiPolygon", "MultiLineString", "GeometryCollection"):
            coords = []
            for part in geom.geoms:
                coords.extend(_geom_to_coords(part))
            return coords
    except Exception:
        pass
    return []
