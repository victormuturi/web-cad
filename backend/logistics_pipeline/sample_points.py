"""
sample_points.py — Study Area + Street Network Sampling
=========================================================
Given a GeoJSON polygon drawn by the user, generates lat/lng sample points
spaced at a configurable interval along the street network within the polygon.

Uses osmnx for road network extraction and shapely for geometry.
"""

import math
import numpy as np
from typing import List, Dict, Any
from shapely.geometry import shape, Point, LineString
from shapely.ops import unary_union

try:
    import osmnx as ox
    import geopandas as gpd
    _HAS_OSMNX = True
    
    # Enable caching to prevent slow repeated Overpass API calls
    ox.settings.use_cache = True
    ox.settings.cache_folder = "./.osmnx_cache"
except ImportError:
    _HAS_OSMNX = False
    print("[SamplePoints] WARNING: osmnx not installed. Falling back to grid sampling.")


def generate_sample_points(
    polygon_geojson: Dict[str, Any],
    interval_m: int = 15,
    network_type: str = "drive",
) -> List[Dict[str, float]]:
    """
    Generate sample points spaced `interval_m` meters along the street network
    within the given GeoJSON polygon.

    Args:
        polygon_geojson: A GeoJSON Polygon or Feature geometry dict.
        interval_m:      Spacing between samples in meters.
        network_type:    OSMnx network type. Options: 'drive', 'walk', 'all'.

    Returns:
        List of {lat, lng, bearing} dicts.
    """
    # Handle both Polygon and Feature input
    geom_dict = polygon_geojson
    if polygon_geojson.get("type") == "Feature":
        geom_dict = polygon_geojson["geometry"]

    poly = shape(geom_dict)

    if _HAS_OSMNX:
        return _sample_from_network(poly, interval_m, network_type)
    else:
        return _sample_from_grid(poly, interval_m)


def _sample_from_network(poly, interval_m: int, network_type: str) -> List[Dict]:
    """Primary method: sample along actual road centrelines."""
    bounds = poly.bounds  # (minx, miny, maxx, maxy)

    try:
        try:
            # OSMnx 2.x+ expects (left, bottom, right, top) i.e. (minx, miny, maxx, maxy)
            G = ox.graph_from_bbox(
                bbox=(bounds[0], bounds[1], bounds[2], bounds[3]),
                network_type=network_type, retain_all=False,
            )
        except TypeError:
            # OSMnx < 2.0
            G = ox.graph_from_bbox(
                north=bounds[3], south=bounds[1],
                east=bounds[2], west=bounds[0],
                network_type=network_type, retain_all=False,
            )
        _, edges = ox.graph_to_gdfs(G)
    except Exception as e:
        print(f"[SamplePoints] OSMnx failed: {e}. Falling back to grid.")
        return _sample_from_grid(poly, interval_m)

    # Degrees per meter at this latitude (approximate)
    lat_centre = (bounds[1] + bounds[3]) / 2
    deg_per_m = 1.0 / (111320 * math.cos(math.radians(lat_centre)))
    interval_deg = interval_m * deg_per_m

    points = []
    for _, edge in edges.iterrows():
        line: LineString = edge.geometry
        clipped = poly.intersection(line)
        if clipped.is_empty:
            continue

        # Handle MultiLineString
        lines = [clipped] if clipped.geom_type == "LineString" else list(clipped.geoms)

        for seg in lines:
            if seg.geom_type != "LineString" or seg.length < interval_deg:
                continue

            distances = np.arange(0, seg.length, interval_deg)
            for d in distances:
                pt = seg.interpolate(d)

                # Bearing at this point (for Street View heading)
                d2 = min(d + interval_deg * 0.5, seg.length)
                pt2 = seg.interpolate(d2)
                bearing = _bearing(pt.y, pt.x, pt2.y, pt2.x)

                points.append({
                    "lat": round(pt.y, 7),
                    "lng": round(pt.x, 7),
                    "bearing": round(bearing, 1),
                })

    # Deduplicate points within 5m of each other
    points = _deduplicate(points, threshold_m=5)
    print(f"[SamplePoints] Generated {len(points)} points (interval={interval_m}m, network).")
    return points


def _sample_from_grid(poly, interval_m: int) -> List[Dict]:
    """Fallback: uniform grid sample within the polygon."""
    bounds = poly.bounds
    lat_c = (bounds[1] + bounds[3]) / 2
    deg_per_m = 1.0 / (111320 * math.cos(math.radians(lat_c)))
    step = interval_m * deg_per_m

    points = []
    lat = bounds[1]
    while lat <= bounds[3]:
        lng = bounds[0]
        while lng <= bounds[2]:
            pt = Point(lng, lat)
            if poly.contains(pt):
                points.append({"lat": round(lat, 7), "lng": round(lng, 7), "bearing": 0.0})
            lng += step
        lat += step

    print(f"[SamplePoints] Generated {len(points)} grid points (interval={interval_m}m).")
    return points


def _bearing(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Compute compass bearing from point 1 to point 2 (degrees)."""
    lat1r, lat2r = math.radians(lat1), math.radians(lat2)
    dlng = math.radians(lng2 - lng1)
    x = math.sin(dlng) * math.cos(lat2r)
    y = math.cos(lat1r) * math.sin(lat2r) - math.sin(lat1r) * math.cos(lat2r) * math.cos(dlng)
    return (math.degrees(math.atan2(x, y)) + 360) % 360


def _deduplicate(points: List[Dict], threshold_m: float = 5) -> List[Dict]:
    """Remove points that are within threshold_m of a previously accepted point."""
    kept = []
    for pt in points:
        duplicate = False
        for k in kept:
            dlat = (pt["lat"] - k["lat"]) * 111320
            dlng = (pt["lng"] - k["lng"]) * 111320 * math.cos(math.radians(pt["lat"]))
            if math.sqrt(dlat**2 + dlng**2) < threshold_m:
                duplicate = True
                break
        if not duplicate:
            kept.append(pt)
    return kept


def estimate_collection_cost(point_count: int, directions: int = 4) -> Dict[str, Any]:
    """
    Estimate GSV API request count and cost.
    Free tier: 28,000 requests/month. Beyond that: $7 per 1,000.
    """
    total_requests = point_count * directions
    free_tier = 28_000
    billable = max(0, total_requests - free_tier)
    cost_usd = (billable / 1000) * 7.0
    return {
        "point_count": point_count,
        "directions_per_point": directions,
        "total_requests": total_requests,
        "within_free_tier": total_requests <= free_tier,
        "estimated_cost_usd": round(cost_usd, 2),
        "note": "Metadata requests (to check panorama availability) are free and not counted.",
    }
