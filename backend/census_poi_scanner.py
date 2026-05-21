"""
CensusPOIScanner
================
Systematically processes Boston census tracts in parallel batches of 5,
fetching all OSM POIs per tract, categorising them, identifying the
commercial corridor (via commercial POI density + road proximity), and
persisting the result as `poi_analysis.json` inside each tract folder.

The nearest road segment to the centroid of every commercial cluster is
also computed and stored so that the StreetColorAnalysis module can use it
to prioritise road-segment sampling.
"""

import os
import json
import math
import time
import threading
import concurrent.futures
import requests
import geopandas as gpd
from shapely.geometry import Point, LineString, shape
from pathlib import Path
from typing import Dict, List, Optional, Any, Tuple

# ── Commercial POI taxonomy ───────────────────────────────────────────────────
# Maps raw OSM keys → broad commercial category buckets.

COMMERCIAL_TAGS = {
    # Retail
    "shop": "retail",
    "supermarket": "retail",
    "convenience": "retail",
    "bakery": "retail",
    "butcher": "retail",
    "clothes": "retail",
    "department_store": "retail",
    "mall": "retail",
    "hardware": "retail",
    "electronics": "retail",
    "jewelry": "retail",
    "optician": "retail",
    "shoes": "retail",
    "sports": "retail",
    "stationery": "retail",
    "mobile_phone": "retail",
    "hairdresser": "retail",
    "beauty": "retail",
    "cosmetics": "retail",
    "furniture": "retail",
    "florist": "retail",
    "bicycle": "retail",
    "bookshop": "retail",
    "toy": "retail",
    "gift": "retail",
    # Food & drink
    "restaurant": "food_drink",
    "cafe": "food_drink",
    "fast_food": "food_drink",
    "bar": "food_drink",
    "pub": "food_drink",
    "food_court": "food_drink",
    "ice_cream": "food_drink",
    "bubble_tea": "food_drink",
    "deli": "food_drink",
    # Finance
    "bank": "finance",
    "atm": "finance",
    "bureau_de_change": "finance",
    "money_transfer": "finance",
    # Office / Professional
    "office": "office",
    "lawyer": "office",
    "insurance": "office",
    "accountant": "office",
    "estate_agent": "office",
    "company": "office",
    "it": "office",
    "coworking": "office",
    # Services
    "fuel": "services",
    "car_wash": "services",
    "laundry": "services",
    "dry_cleaning": "services",
    "post_office": "services",
    "copy_shop": "services",
    "pharmacy": "services",
    "clinic": "services",
    "dentist": "services",
    "veterinary": "services",
    "gym": "services",
    # Hospitality
    "hotel": "hospitality",
    "hostel": "hospitality",
    "motel": "hospitality",
    "guest_house": "hospitality",
    # Entertainment / Culture
    "cinema": "entertainment",
    "theatre": "entertainment",
    "nightclub": "entertainment",
    "museum": "entertainment",
    "gallery": "entertainment",
    "attraction": "entertainment",
    # Civic / Community (non-commercial, but important context)
    "school": "civic",
    "hospital": "civic",
    "university": "civic",
    "library": "civic",
    "place_of_worship": "civic",
    "community_centre": "civic",
    "townhall": "civic",
    # Transit
    "station": "transit",
    "bus_stop": "transit",
    "subway_entrance": "transit",
    "tram_stop": "transit",
    # Parks / Recreation
    "park": "recreation",
    "playground": "recreation",
    "sports_centre": "recreation",
    "stadium": "recreation",
    "garden": "recreation",
}

# Categories that constitute "commercial" for corridor analysis
COMMERCIAL_BUCKETS = {"retail", "food_drink", "finance", "office", "services", "hospitality", "entertainment"}

_OFFLINE_POIS = None
_OFFLINE_ROADS = None

def _load_offline_data():
    global _OFFLINE_POIS, _OFFLINE_ROADS
    
    if _OFFLINE_POIS is not None:
        return

    data_dir = Path(__file__).parent / "data"
    poi_path = data_dir / "boston_pois.geojson"
    road_path = data_dir / "boston_roads.geojson"
    
    _OFFLINE_POIS = []
    if poi_path.exists():
        try:
            with open(poi_path, "r", encoding="utf-8") as f:
                fc = json.load(f)
                features = fc.get("features", [])
                for feat in features:
                    geom = feat.get("geometry", {})
                    props = feat.get("properties", {})
                    if geom.get("type") == "Point":
                        coords = geom.get("coordinates", [0, 0])
                        _OFFLINE_POIS.append({
                            "id": props.get("id", "unknown"),
                            "name": props.get("name", "Unknown"),
                            "type": props.get("amenity") or props.get("shop") or props.get("leisure") or "other",
                            "coords": {"lat": coords[1], "lng": coords[0]},
                        })
            print(f"[OfflineData] Loaded {len(_OFFLINE_POIS)} POIs from {poi_path.name}")
        except Exception as e:
            print(f"[OfflineData] Failed to load {poi_path.name}: {e}")
            _OFFLINE_POIS = []
    else:
        _OFFLINE_POIS = []

    _OFFLINE_ROADS = None
    if road_path.exists():
        try:
            import geopandas as gpd
            _OFFLINE_ROADS = gpd.read_file(road_path)
            if _OFFLINE_ROADS.crs is None or _OFFLINE_ROADS.crs.to_epsg() != 4326:
                _OFFLINE_ROADS = _OFFLINE_ROADS.to_crs("EPSG:4326")
            print(f"[OfflineData] Loaded {_OFFLINE_ROADS.shape[0]} road segments from {road_path.name}")
        except Exception as e:
            print(f"[OfflineData] Failed to load {road_path.name}: {e}")
            _OFFLINE_ROADS = None



def _categorise_poi(poi: Dict[str, Any]) -> str:
    """
    Assigns a broad category string to a raw OSM POI dict.
    `poi` comes from airport_planning.data_ingestion.get_nearby_poi().
    """
    raw_type = str(poi.get("type", "other")).lower()

    # Direct lookup
    if raw_type in COMMERCIAL_TAGS:
        return COMMERCIAL_TAGS[raw_type]

    # Try partial match (e.g. 'fast_food' prefix)
    for key, cat in COMMERCIAL_TAGS.items():
        if key in raw_type or raw_type in key:
            return cat

    return "other"


def _haversine_m(lat1, lng1, lat2, lng2) -> float:
    R = 6_371_000
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlam = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2) ** 2
    return R * 2 * math.asin(math.sqrt(a))


def _centroid(points: List[Dict]) -> Tuple[float, float]:
    lats = [p["lat"] for p in points]
    lngs = [p["lng"] for p in points]
    return sum(lats) / len(lats), sum(lngs) / len(lngs)


def _bearing(lat1, lng1, lat2, lng2) -> float:
    """Returns compass bearing in degrees from point 1 → 2."""
    import math as _m
    dLng = _m.radians(lng2 - lng1)
    lat1r = _m.radians(lat1); lat2r = _m.radians(lat2)
    x = _m.sin(dLng) * _m.cos(lat2r)
    y = _m.cos(lat1r) * _m.sin(lat2r) - _m.sin(lat1r) * _m.cos(lat2r) * _m.cos(dLng)
    return (_m.degrees(_m.atan2(x, y)) + 360) % 360


def _nearest_road_segment(cluster_lat: float, cluster_lng: float, road_edges) -> Optional[Dict]:
    """
    Given a cluster centroid and a list of OSMnx edge dicts (with geometry),
    return the nearest road segment id, name, type and approximate distance.
    """
    best = None
    best_dist = float("inf")
    for edge in road_edges:
        pts = edge.get("points", [])
        if not pts:
            continue
        mid = pts[len(pts) // 2]
        d = _haversine_m(cluster_lat, cluster_lng, mid["lat"], mid["lng"])
        if d < best_dist:
            best_dist = d
            best = {
                "road_id": edge.get("id"),
                "name": edge.get("name"),
                "type": edge.get("type"),
                "category": edge.get("category"),
                "distance_m": round(best_dist, 1),
            }
    return best


class CensusPOIScanner:
    """
    Parallel scanner: processes 5 census tracts at a time.
    For each tract it:
      1. Fetches the tract centroid from the archive metadata.
      2. Fetches all OSM POIs within the tract bounding-box.
      3. Categorises each POI.
      4. Identifies commercial clusters (density-weighted spatial grouping).
      5. Finds the nearest road segment to each commercial cluster.
      6. Saves a `poi_analysis.json` next to `tract_metadata.json`.
    """

    PARALLEL_TRACTS = 5
    POI_RADIUS_KM = 0.8          # Search radius per tract centroid
    MIN_COMMERCIAL_POIS = 1      # Less restrictive: even 1 POI marks a road as commercial
    CLUSTER_RADIUS_M = 200       # Merge commercial POIs within 200 m

    def __init__(self, archive_base: Optional[Path] = None):
        self._archive_base = archive_base or (
            Path(__file__).parent / "data" / "archive"
        )
        self._jobs: Dict[str, Dict] = {}
        self._lock = threading.Lock()
        self.cached_city_edges = None

    # ── Public API ─────────────────────────────────────────────────────────────

    def start_scan(
        self,
        city: str = "Boston, MA",
        job_id: Optional[str] = None,
        max_tracts: Optional[int] = None,        # None = all tracts
        batch_size: int = PARALLEL_TRACTS,
        overwrite: bool = False,
    ) -> str:
        job_id = job_id or f"poi_scan_{city.lower().replace(' ', '_').replace(',', '')}_{int(time.time())}"

        with self._lock:
            if job_id in self._jobs and self._jobs[job_id]["status"] == "running":
                return job_id

            self._jobs[job_id] = {
                "status": "starting",
                "city": city,
                "progress": 0.0,
                "total_tracts": 0,
                "completed_tracts": 0,
                "failed_tracts": 0,
                "commercial_corridors_found": 0,
                "batch_size": batch_size,
                "max_tracts": max_tracts,
                "overwrite": overwrite,
                "start_time": time.time(),
                "current_batch": [],
                "results_preview": [],          # last N tract results for UI
            }

        # Load the OFFLINE road network for the entire city
        _load_offline_data()
        if _OFFLINE_ROADS is not None:
            self.cached_city_edges = _OFFLINE_ROADS
            print(f"[CensusPOIScanner] Successfully loaded {len(self.cached_city_edges)} roads from local GeoJSON.")
        else:
            print("[CensusPOIScanner] ERROR: boston_roads.geojson not found. Cannot proceed with offline scan.")
            # We don't raise here to avoid crashing the server, but the job status will reflect failure.

        t = threading.Thread(
            target=self._run_scan,
            args=(city, job_id, max_tracts, batch_size, overwrite),
            daemon=True,
        )
        t.start()
        return job_id

    def get_status(self, job_id: str) -> Optional[Dict]:
        with self._lock:
            return self._jobs.get(job_id)

    # ── Internal runner ────────────────────────────────────────────────────────

    def _run_scan(
        self,
        city: str,
        job_id: str,
        max_tracts: Optional[int],
        batch_size: int,
        overwrite: bool,
    ):
        try:
            city_slug = city.split(",")[0].lower().strip()
            city_archive = self._archive_base / city_slug

            if not city_archive.exists():
                raise FileNotFoundError(
                    f"No archive found for city '{city_slug}' at {city_archive}"
                )

            # --- CITY-WIDE TRACT DISCOVERY ---
            # Instead of just looking at folders, we try to discover ALL tracts for the city.
            discovered_tracts: List[Dict] = []
            
            try:
                print(f"[CensusPOIScanner] Discovering all tracts for {city} via TIGERweb...")
                import osmnx as ox
                city_gdf = ox.geocode_to_gdf(city)
                bbox = city_gdf.total_bounds # [minx, miny, maxx, maxy]
                
                tiger_url = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Tracts_Blocks/MapServer/8/query"
                params = {
                    "geometry": f"{bbox[0]},{bbox[1]},{bbox[2]},{bbox[3]}",
                    "geometryType": "esriGeometryEnvelope",
                    "spatialRel": "esriSpatialRelIntersects",
                    "inSR": "4326",
                    "outSR": "4326",
                    "outFields": "GEOID",
                    "f": "geojson"
                }
                resp = requests.get(tiger_url, params=params, timeout=15)
                data = resp.json()
                
                if "features" in data:
                    tract_collection = gpd.read_file(json.dumps(data), driver='GeoJSON')
                    # Clip to city boundary to be precise
                    tracts_in_city = gpd.clip(tract_collection, city_gdf.to_crs(tract_collection.crs))
                    
                    for _, row in tracts_in_city.iterrows():
                        geoid = str(row["GEOID"])
                        # Get centroid
                        centroid = row.geometry.centroid
                        discovered_tracts.append({
                            "geoid": geoid,
                            "lat": centroid.y,
                            "lng": centroid.x,
                            "geometry": row.geometry.__geo_interface__
                        })
                    # Sort tracts to prioritize Suffolk County (Boston proper) for visual verification
                    discovered_tracts.sort(key=lambda t: (not t['geoid'].startswith('25025'), t['geoid']))
                    print(f"[CensusPOIScanner] Discovered {len(discovered_tracts)} tracts for {city}. Sorted to prioritize Suffolk County.")
            except Exception as e:
                print(f"[CensusPOIScanner] ⚠ Tract discovery failed: {e}. Falling back to existing folders.")
                discovered_tracts = []

            # Sync discovered tracts with disk
            final_tract_jobs = []
            
            # 1. Add discovered tracts
            for t in discovered_tracts:
                t_dir = city_archive / t["geoid"]
                if not t_dir.exists():
                    t_dir.mkdir(parents=True, exist_ok=True)
                
                meta_path = t_dir / "tract_metadata.json"
                # Overwrite/Update metadata to include geometry
                with open(meta_path, "w") as f:
                    json.dump({
                        "geoid": t["geoid"],
                        "city": city,
                        "centroid": {"lat": t["lat"], "lng": t["lng"]},
                        "geometry": t["geometry"]
                    }, f, indent=2)
                final_tract_jobs.append(t_dir)

            # 2. Add any existing folders that weren't discovered (just in case)
            discovered_geoids = {t["geoid"] for t in discovered_tracts}
            for d in city_archive.iterdir():
                if d.is_dir() and d.name not in discovered_geoids:
                    final_tract_jobs.append(d)

            # STRICT BOSTON FILTER: Only keep Suffolk County (25025)
            final_tract_jobs = [d for d in final_tract_jobs if d.name.startswith('25025')]
            final_tract_jobs = sorted(final_tract_jobs, key=lambda d: d.name)

            if max_tracts:
                final_tract_jobs = final_tract_jobs[:max_tracts]

            total = len(final_tract_jobs)
            with self._lock:
                self._jobs[job_id]["total_tracts"] = total
                self._jobs[job_id]["status"] = "running"

            print(f"[CensusPOIScanner] Job {job_id}: scanning {total} tracts in batches of {batch_size}")

            # Process in parallel batches
            completed = 0
            corridors_found = 0

            for batch_start in range(0, total, batch_size):
                batch = final_tract_jobs[batch_start: batch_start + batch_size]

                with self._lock:
                    self._jobs[job_id]["current_batch"] = [d.name for d in batch]

                # Run batch in parallel
                with concurrent.futures.ThreadPoolExecutor(max_workers=batch_size) as pool:
                    futures = {
                        pool.submit(self._analyse_tract, d, city, overwrite): d
                        for d in batch
                    }
                    for future in concurrent.futures.as_completed(futures):
                        tract_dir = futures[future]
                        try:
                            result = future.result()
                        except Exception as exc:
                            print(f"[CensusPOIScanner] Tract {tract_dir.name} error: {exc}")
                            result = {"geoid": tract_dir.name, "error": str(exc)}
                            with self._lock:
                                self._jobs[job_id]["failed_tracts"] += 1

                        completed += 1
                        if result.get("commercial_corridors"):
                            corridors_found += len(result["commercial_corridors"])

                        with self._lock:
                            self._jobs[job_id]["completed_tracts"] = completed
                            self._jobs[job_id]["commercial_corridors_found"] = corridors_found
                            self._jobs[job_id]["progress"] = round(completed / total * 100, 1)
                            # Keep a rolling window of the last 10 results for the UI
                            preview = self._jobs[job_id]["results_preview"]
                            preview.append(result)
                            if len(preview) > 10:
                                preview.pop(0)

                # Cooldown between batches to avoid OSM rate limits
                time.sleep(1.5)

            with self._lock:
                self._jobs[job_id]["status"] = "completed"
                self._jobs[job_id]["progress"] = 100.0
                self._jobs[job_id]["end_time"] = time.time()

            print(
                f"[CensusPOIScanner] Job {job_id} done. "
                f"{completed}/{total} tracts, {corridors_found} corridors."
            )

        except Exception as exc:
            import traceback
            traceback.print_exc()
            with self._lock:
                self._jobs[job_id]["status"] = "failed"
                self._jobs[job_id]["error"] = str(exc)

    # ── Per-tract analysis ─────────────────────────────────────────────────────

    def _analyse_tract(self, tract_dir: Path, city: str, overwrite: bool) -> Dict:
        """
        Full pipeline for one census tract.
        Returns a summary dict (also written to disk as poi_analysis.json).
        """
        geoid = tract_dir.name
        out_path = tract_dir / "poi_analysis.json"

        if out_path.exists() and not overwrite:
            try:
                with open(out_path) as f:
                    cached = json.load(f)
                cached["_cached"] = True
                print(f"[CensusPOIScanner] SKIP (cached): {geoid}")
                return cached
            except Exception:
                pass  # re-run if file is corrupt

        # 1. Read tract centroid and geometry from metadata
        meta_path = tract_dir / "tract_metadata.json"
        lat, lng, income = self._get_centroid_from_metadata(meta_path, tract_dir)
        
        with open(meta_path) as f:
            meta = json.load(f)
        tract_geometry = meta.get("geometry")

        print(f"[CensusPOIScanner] ═══ Analysing tract {geoid} centroid=({lat:.5f},{lng:.5f}) ═══")

        # 2. Fetch POIs via existing data_ingestion helper
        pois = self._fetch_pois(lat, lng)

        # 3. Categorise each POI
        for poi in pois:
            poi["broad_category"] = _categorise_poi(poi)

        # 4. Build category composition
        composition: Dict[str, int] = {}
        for poi in pois:
            cat = poi["broad_category"]
            composition[cat] = composition.get(cat, 0) + 1

        total_pois = len(pois)
        commercial_pois = [p for p in pois if p["broad_category"] in COMMERCIAL_BUCKETS]
        commercial_count = len(commercial_pois)
        commercial_ratio = round(commercial_count / max(total_pois, 1), 3)

        print(f"[CensusPOIScanner] [TRACT {geoid}] Total POIs: {total_pois}, Commercial: {commercial_count} ({commercial_ratio*100:.1f}%)")
        if composition:
            comp_str = " | ".join(f"{k}:{v}" for k, v in sorted(composition.items(), key=lambda x: -x[1]))
            print(f"[CensusPOIScanner] [TRACT {geoid}] Category breakdown: {comp_str}")
        else:
            print(f"[CensusPOIScanner] [TRACT {geoid}] No POIs found — tract will have no corridors.")

        # 5. Fetch raw road edges for geometry extraction
        print(f"[CensusPOIScanner] [TRACT {geoid}] Fetching road network...")
        raw_edges = self._fetch_road_edges_raw(lat, lng)
        edge_count = len(raw_edges) if raw_edges is not None else 0
        print(f"[CensusPOIScanner] [TRACT {geoid}] Road edges fetched: {edge_count}")

        # 6. Cluster commercial POIs → corridors (with road geometry)
        # We pass tract_geometry to filter out border roads
        corridors = self._identify_commercial_corridors(
            commercial_pois, raw_edges, geoid=geoid, tract_geometry=tract_geometry
        )
        
        # 6b. NO FALLBACK (as requested): If no POIs found, we record 0 corridors.
        if not corridors:
            print(f"[CensusPOIScanner] [TRACT {geoid}] No commercial POIs found in offline data.")

        print(f"[CensusPOIScanner] [TRACT {geoid}] Identified {len(corridors)} commercial corridor(s):")
        for ci, cor in enumerate(corridors):
            print(f"[CensusPOIScanner]   [{ci}] road='{cor.get('road_name') or '(unnamed)'}' "
                  f"poi_count={cor['poi_count']} category={cor['dominant_category']} "
                  f"radius={cor['radius_m']:.0f}m centroid=({cor['centroid_lat']:.5f},{cor['centroid_lng']:.5f}) "
                  f"road_segments={len(cor.get('road_geometries', []))}")

        # 7. Nearest road fallback via simplified edges
        road_edges = self._fetch_road_edges(lat, lng)
        for corridor in corridors:
            if not corridor.get("road_name") and not corridor.get("road_geometries"):
                c_lat, c_lng = corridor["centroid_lat"], corridor["centroid_lng"]
                nearest = _nearest_road_segment(c_lat, c_lng, road_edges)
                corridor["nearest_road"] = nearest
                if nearest:
                    print(f"[CensusPOIScanner] [TRACT {geoid}] Fallback road for unnamed corridor: '{nearest.get('name')}' at {nearest.get('distance_m')}m")

        # 8. Generate corridor-balanced sample points (samples_per_tract=25 default)
        #    Distribute proportionally by poi_count, min 2 points per corridor,
        #    across top-4 corridors only (3–4 distinct streets).
        # 8. GSV Sampling: Master Set (50 points per tract)
        #    Balanced density for color analysis comparison.
        SAMPLES_PER_TRACT = 50
        sample_points: List[Dict] = []
        
        if corridors and raw_edges is not None:
            # Distribute 50 points across all corridors proportional to their POI count
            total_poi_weight = sum(c["poi_count"] for c in corridors)
            print(f"[CensusPOIScanner] [TRACT {geoid}] Distributing {SAMPLES_PER_TRACT} pts across {len(corridors)} corridors.")
            
            for cidx, corridor in enumerate(corridors):
                # Ensure every corridor gets at least 2 points, then scale
                alloc = max(2, round((corridor["poi_count"] / max(total_poi_weight, 1)) * SAMPLES_PER_TRACT))
                
                geoms = corridor.get("road_geometries", [])
                if not geoms:
                    continue
                
                pts_added = 0
                per_seg = max(1, alloc // max(len(geoms), 1))
                for feat in geoms:
                    coords = feat["geometry"]["coordinates"]
                    if len(coords) < 2:
                        continue
                    for i in range(1, per_seg + 1):
                        frac = i / (per_seg + 1)
                        idx_f = frac * (len(coords) - 1)
                        lo = int(idx_f); hi = min(lo + 1, len(coords) - 1)
                        t = idx_f - lo
                        pt_lng = coords[lo][0] + t * (coords[hi][0] - coords[lo][0])
                        pt_lat = coords[lo][1] + t * (coords[hi][1] - coords[lo][1])
                        # heading along road
                        if lo < len(coords) - 1:
                            hdg = _bearing(coords[lo][1], coords[lo][0], coords[hi][1], coords[hi][0])
                        else:
                            hdg = 0.0
                        sample_points.append({
                            "lat": round(pt_lat, 7),
                            "lng": round(pt_lng, 7),
                            "heading": round(hdg, 1),
                            "corridor_idx": cidx,
                            "road_name": corridor.get("road_name"),
                            "dominant_category": corridor["dominant_category"],
                        })
                        pts_added += 1
                        if pts_added >= alloc:
                            break
                    if pts_added >= alloc:
                        break
        
        # Final safety clip to exactly budget
        sample_points = sample_points[:SAMPLES_PER_TRACT]
        print(f"[CensusPOIScanner] [TRACT {geoid}] Total commercial sample points generated: {len(sample_points)}")

        # 9. Dominant corridor
        dominant_corridor = max(corridors, key=lambda c: c["poi_count"]) if corridors else None

        result = {
            "geoid": geoid,
            "city": city,
            "centroid": {"lat": lat, "lng": lng},
            "income": income,
            "total_pois": total_pois,
            "commercial_pois": commercial_count,
            "commercial_ratio": commercial_ratio,
            "poi_composition": composition,
            "dominant_usage": max(composition, key=composition.get) if composition else "unknown",
            "commercial_corridors": corridors,
            "dominant_corridor": dominant_corridor,
            "sample_points": sample_points,
            "road_segment_targets": [
                {"name": c.get("road_name"), "dominant_category": c["dominant_category"]}
                for c in corridors if c.get("road_name")
            ],
            "analysed_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        }

        # 8. Persist
        try:
            with open(out_path, "w") as f:
                json.dump(result, f, indent=2)
            print(f"[CensusPOIScanner] Saved {out_path.name} for {geoid}")
        except Exception as exc:
            print(f"[CensusPOIScanner] Write error for {geoid}: {exc}")

        # 9. Enrich tract_metadata.json with a summary (non-destructive merge)
        try:
            self._enrich_metadata(meta_path, result)
        except Exception:
            pass

        return result

    # ── Helpers ───────────────────────────────────────────────────────────────

    def _get_centroid_from_metadata(
        self, meta_path: Path, tract_dir: Path
    ) -> Tuple[float, float, int]:
        """
        Returns (lat, lng, income).
        Falls back to computing centroid from any .webp filenames in the tract dir.
        """
        income = 0
        if meta_path.exists():
            try:
                with open(meta_path) as f:
                    meta = json.load(f)
                income = meta.get("income", 0)
                # If metadata already has centroid
                if "centroid" in meta:
                    c = meta["centroid"]
                    return float(c["lat"]), float(c["lng"]), income
            except Exception:
                pass

        # Derive centroid from filenames: {lat}_{lng}_{heading}.webp
        lats, lngs = [], []
        for webp in tract_dir.glob("*.webp"):
            try:
                stem = webp.stem
                last = stem.rfind("_")
                rest = stem[:last]
                mid = rest.rfind("_")
                lats.append(float(rest[:mid]))
                lngs.append(float(rest[mid + 1:]))
            except Exception:
                pass

        if lats:
            return sum(lats) / len(lats), sum(lngs) / len(lngs), income

        # Absolute fallback: Boston city centre
        return 42.3601, -71.0589, income

    def _fetch_pois(self, lat: float, lng: float) -> List[Dict]:
        _load_offline_data()
        
        if _OFFLINE_POIS is None:
            raise RuntimeError("OFFLINE POI DATA MISSING: Please ensure backend/data/boston_pois.geojson exists.")

        local_pois = []
        for poi in _OFFLINE_POIS:
            if _haversine_m(lat, lng, poi["coords"]["lat"], poi["coords"]["lng"]) <= self.POI_RADIUS_KM * 1000:
                local_pois.append(poi)
        return local_pois

    def _fetch_road_edges_raw(self, lat: float, lng: float):
        """
        Returns raw OSMnx edges GeoDataFrame (WGS84) for the area around lat/lng.
        Projected edges are used for accurate length-based sampling.
        """
        _load_offline_data()
        
        if _OFFLINE_ROADS is not None:
            # Crop offline roads
            from shapely.geometry import Point
            import geopandas as gpd
            radius_deg = self.POI_RADIUS_KM / 111.0
            pt = Point(lng, lat)
            circle = pt.buffer(radius_deg)
            cropped = _OFFLINE_ROADS[_OFFLINE_ROADS.intersects(circle)].copy()
            # If in offline mode, we ONLY use offline data.
            return cropped if not cropped.empty else None

        try:
            import osmnx as ox
            G = ox.graph_from_point(
                (round(lat, 4), round(lng, 4)),
                dist=int(self.POI_RADIUS_KM * 1000),
                network_type="drive",
                simplify=True,
            )
            if G is None:
                return None
            edges = ox.graph_to_gdfs(G, nodes=False)
            return edges.to_crs("EPSG:4326")
        except Exception as exc:
            print(f"[CensusPOIScanner] Raw road fetch error at ({lat},{lng}): {exc}")
            return None

    def _fetch_road_edges(self, lat: float, lng: float) -> List[Dict]:
        """
        Returns simplified road edge dicts for nearest-road lookup.
        """
        _load_offline_data()
        
        if _OFFLINE_ROADS is None:
            raise RuntimeError("OFFLINE ROAD DATA MISSING: Please ensure backend/data/boston_roads.geojson exists.")

        from shapely.geometry import Point, LineString
        radius_deg = self.POI_RADIUS_KM / 111.0
        pt = Point(lng, lat)
        circle = pt.buffer(radius_deg)
        cropped = _OFFLINE_ROADS[_OFFLINE_ROADS.intersects(circle)].copy()
        
        roads = []
        if not cropped.empty:
            for idx, row in cropped.iterrows():
                geom = row.geometry
                if isinstance(geom, LineString):
                    coords = [{"lat": y, "lng": x} for x, y in geom.coords]
                    roads.append({
                        "id": str(idx),
                        "geometry": coords,
                        "highway": row.get("highway", "unclassified"),
                        "name": row.get("name", "Unknown")
                    })
        return roads

    def _identify_commercial_corridors(
        self, commercial_pois: List[Dict], raw_edges=None, geoid: str = "unknown", tract_geometry: Optional[Dict] = None
    ) -> List[Dict]:
        """
        Density-based clustering of commercial POIs → corridors.
        Each corridor is enriched with:
          - The roads that run through it (road_geometries: list of GeoJSON LineStrings)
          - A 'road_name' key for deduplication across corridors (one street per corridor)
        
        FILTER: If tract_geometry is provided, road segments MUST be strictly within the tract.
        
        Returns corridors sorted by poi_count desc.
        """
        if not commercial_pois:
            print(f"[CensusPOIScanner] [Corridor] No commercial POIs — skipping cluster analysis.")
            return []

        print(f"[CensusPOIScanner] [Corridor] Clustering {len(commercial_pois)} commercial POIs with radius={self.CLUSTER_RADIUS_M}m")
        unassigned = list(commercial_pois)
        clusters: List[List[Dict]] = []

        while unassigned:
            seed = unassigned.pop(0)
            cluster = [seed]
            s_lat = seed["coords"]["lat"]
            s_lng = seed["coords"]["lng"]
            remaining = []
            for poi in unassigned:
                p_lat = poi["coords"]["lat"]
                p_lng = poi["coords"]["lng"]
                if _haversine_m(s_lat, s_lng, p_lat, p_lng) <= self.CLUSTER_RADIUS_M:
                    cluster.append(poi)
                else:
                    remaining.append(poi)
            unassigned = remaining
            clusters.append(cluster)

        print(f"[CensusPOIScanner] [Corridor] Raw clusters: {len(clusters)} (min threshold={self.MIN_COMMERCIAL_POIS} POIs)")

        corridors = []
        used_road_names: set = set()   # ensure each corridor is on a distinct street
        skipped_small = sum(1 for cl in clusters if len(cl) < self.MIN_COMMERCIAL_POIS)
        qualifying = [cl for cl in clusters if len(cl) >= self.MIN_COMMERCIAL_POIS]
        if skipped_small:
            print(f"[CensusPOIScanner] [Corridor] Skipping {skipped_small} under-threshold cluster(s). Qualifying: {len(qualifying)}")

        for cluster_rank, cluster in enumerate(sorted(qualifying, key=len, reverse=True)):
            lats = [p["coords"]["lat"] for p in cluster]
            lngs = [p["coords"]["lng"] for p in cluster]
            c_lat = sum(lats) / len(lats)
            c_lng = sum(lngs) / len(lngs)

            cat_counts: Dict[str, int] = {}
            for p in cluster:
                cat = p["broad_category"]
                cat_counts[cat] = cat_counts.get(cat, 0) + 1
            dominant_cat = max(cat_counts, key=cat_counts.get)

            radius_m = max(
                _haversine_m(c_lat, c_lng, p["coords"]["lat"], p["coords"]["lng"])
                for p in cluster
            ) if len(cluster) > 1 else 50.0

            print(f"[CensusPOIScanner] [Corridor] Cluster rank={cluster_rank}: "
                  f"{len(cluster)} POIs, dominant={dominant_cat}, "
                  f"centroid=({c_lat:.5f},{c_lng:.5f}), spread={radius_m:.0f}m")

            # ── Road geometry ─────────────────────────────────────────────
            road_geometries: List[Dict] = []
            road_name: Optional[str] = None

            if raw_edges is not None:
                try:
                    import pandas as pd
                    from shapely.geometry import Point as ShapelyPoint
                    corridor_point = ShapelyPoint(c_lng, c_lat)
                    # Find roads whose midpoint is within 2× the cluster radius
                    search_r_deg = (radius_m * 2 + 100) / 111_000  # rough deg
                    nearby = raw_edges[
                        raw_edges.geometry.centroid.distance(corridor_point) <= search_r_deg
                    ]

                    # --- VISUAL VERIFICATION LAYER ---
                    if tract_geometry and not nearby.empty:
                        from shapely.geometry import shape
                        try:
                            tract_shape = shape(tract_geometry)
                            # 1. We use .within() to ensure that shared/border roads are DISCARDED.
                            nearby = nearby[nearby.geometry.within(tract_shape)].copy()
                            
                            # 2. Assign a unique color based on GEOID for visual verification
                            import hashlib
                            color_hex = f"#{hashlib.md5(geoid.encode()).hexdigest()[:6]}"
                            nearby["debug_color"] = color_hex
                            
                            if nearby.empty:
                                print(f"[CensusPOIScanner] [TRACT {geoid}] No roads found intersecting tract.")
                        except Exception as e:
                            print(f"[CensusPOIScanner] [TRACT {geoid}] Border check error: {e}")
                    # --------------------------------
                    # Sort by distance to corridor centroid
                    nearby = nearby.copy()
                    nearby["_dist"] = nearby.geometry.centroid.distance(corridor_point)
                    nearby = nearby.sort_values("_dist")

                    # Pick the nearest road that isn't already used by a bigger corridor
                    for _, row in nearby.iterrows():
                        r_name = row.get("name", None)
                        if isinstance(r_name, float):  # NaN
                            r_name = None
                        key = r_name.lower().strip() if r_name else None
                        if key and key in used_road_names:
                            print(f"[CensusPOIScanner] [Corridor]   Road '{r_name}' already claimed by a larger cluster — skipping.")
                            continue
                        road_name = r_name
                        if key:
                            used_road_names.add(key)
                        print(f"[CensusPOIScanner] [Corridor]   Selected road: '{road_name}' for cluster rank={cluster_rank}")
                        break

                    # Collect all road segments that share this road name within the corridor
                    if road_name:
                        matching = nearby[
                            nearby.get("name", pd.Series()).fillna("").str.lower() == (road_name or "").lower()
                        ]
                    else:
                        matching = nearby.head(3)  # unnamed roads: take 3 nearest segments

                    is_dominant = (cluster_rank == 0)
                    for _, seg in matching.head(8).iterrows():
                        if seg.geometry.geom_type == "LineString":
                            coords = [[pt[0], pt[1]] for pt in seg.geometry.coords]
                            road_geometries.append({
                                "type": "Feature",
                                "geometry": {"type": "LineString", "coordinates": coords},
                                "properties": {
                                    "name": road_name,
                                    "highway": row.get("highway", None),
                                    "dominant_category": dominant_cat,
                                    "poi_count": len(cluster),
                                    "geoid": geoid,
                                    "debug_color": seg.get("debug_color", "#FFA500"),
                                    "is_dominant": is_dominant
                                }
                            })
                except Exception as e:
                    print(f"[Corridor geometry] Error: {e}")

            corridors.append({
                "poi_count": len(cluster),
                "centroid_lat": round(c_lat, 6),
                "centroid_lng": round(c_lng, 6),
                "radius_m": round(radius_m, 1),
                "dominant_category": dominant_cat,
                "category_breakdown": cat_counts,
                "road_name": road_name,
                "road_geometries": road_geometries,
                "poi_names": [p.get("name", "Unknown") for p in cluster[:10]],
            })

        corridors.sort(key=lambda c: c["poi_count"], reverse=True)
        return corridors

    def _enrich_metadata(self, meta_path: Path, result: Dict):
        """
        Non-destructively adds POI summary fields to tract_metadata.json.
        """
        if not meta_path.exists():
            return
        with open(meta_path) as f:
            meta = json.load(f)

        meta["centroid"] = result["centroid"]
        meta["total_pois"] = result["total_pois"]
        meta["commercial_pois"] = result["commercial_pois"]
        meta["commercial_ratio"] = result["commercial_ratio"]
        meta["dominant_usage"] = result["dominant_usage"]
        meta["commercial_corridors_count"] = len(result["commercial_corridors"])
        if result.get("dominant_corridor"):
            dc = result["dominant_corridor"]
            meta["dominant_corridor"] = {
                "centroid_lat": dc["centroid_lat"],
                "centroid_lng": dc["centroid_lng"],
                "poi_count": dc["poi_count"],
                "dominant_category": dc["dominant_category"],
            }

        with open(meta_path, "w") as f:
            json.dump(meta, f, indent=4)


# Singleton
census_poi_scanner = CensusPOIScanner()
