import os
import json
import math
import time
import hashlib
import requests
import threading
import osmnx as ox
import geopandas as gpd
from pathlib import Path
from typing import Dict, List, Optional
from shapely.geometry import Point
from gsv_service import GSVService


# ── Rate limit config ────────────────────────────────────────────────────────
RATE_DELAY_S       = 0.25   # base delay between fetches (~4 req/s, well under 50/s)
BACKOFF_BASE_S     = 2.0    # initial retry wait on failure
BACKOFF_MAX_S      = 60.0   # cap for exponential backoff
MAX_RETRIES        = 4      # max retries per image before skipping
RECENT_IMG_WINDOW  = 50     # rolling window for real-time filmstrip

# ── Proximity fallback config ────────────────────────────────────────────────
FALLBACK_RADIUS_M  = 100    # meters to search for nearest existing archive image


def _haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Fast haversine distance in metres."""
    R = 6_371_000
    dlat = math.radians(lat2 - lat1)
    dlng = math.radians(lng2 - lng1)
    a = math.sin(dlat / 2) ** 2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlng / 2) ** 2
    return R * 2 * math.asin(math.sqrt(a))


class CityOrchestrator:
    """
    Manages large-scale urban analytics by breaking cities down into Census Tracts
    and orchestrating background batch archiving of GSV imagery.
    """

    def __init__(self):
        self._gsv_service = GSVService()
        self._jobs: Dict[str, Dict] = {}
        self._tract_cache: Dict[str, List] = {}   # Memoization: GEOID → sample_pts
        self._lock = threading.Lock()

    # ── Public API ────────────────────────────────────────────────────────────

    def get_status(self, job_id: str) -> Optional[Dict]:
        with self._lock:
            return self._jobs.get(job_id)

    def start_city_archive(
        self,
        city_query: str = "Boston, MA",
        interval_m: int = 50,
        job_id: str = "boston_full",
        samples_per_tract: int = 20,
        cache_only: bool = False,
        max_tracts: Optional[int] = None,
    ) -> str:
        """Starts a background process to archive an entire city."""
        with self._lock:
            if job_id in self._jobs and self._jobs[job_id]["status"] == "running":
                return job_id

            self._jobs[job_id] = {
                "status": "starting",
                "progress": 0,
                "total_tracts": 0,
                "completed_tracts": 0,
                "images_archived": 0,
                "estimated_total_images": 0,
                "current_geoid": None,
                "city": city_query,
                "interval_m": interval_m,
                "samples_per_tract": samples_per_tract,
                "cache_only": cache_only,
                "max_tracts": max_tracts,
                "start_time": None,
                "recent_images": [],
                "income_map": {},
            }

        thread = threading.Thread(
            target=self._orchestrate_job,
            args=(city_query, interval_m, job_id, samples_per_tract, cache_only, max_tracts),
            daemon=True,
        )
        thread.start()
        return job_id

    # ── Internal job ─────────────────────────────────────────────────────────

    def _orchestrate_job(
        self,
        city_query: str,
        interval_m: int,
        job_id: str,
        samples_per_tract: int = 20,
        cache_only: bool = False,
        max_tracts: Optional[int] = None,
    ):
        try:
            start_t = time.time()
            with self._lock:
                self._jobs[job_id]["start_time"] = start_t

            print(f"[CityOrchestrator] Starting job {job_id} for {city_query}")

            # ── 1. Geocode city boundary ──────────────────────────────────────
            city_gdf = ox.geocode_to_gdf(city_query)
            bbox = city_gdf.total_bounds

            # ── 2. Fetch census tracts from TIGERweb ──────────────────────────
            tiger_url = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Tracts_Blocks/MapServer/8/query"
            params = {
                "geometry": f"{bbox[0]},{bbox[1]},{bbox[2]},{bbox[3]}",
                "geometryType": "esriGeometryEnvelope",
                "spatialRel": "esriSpatialRelIntersects",
                "inSR": "4326",
                "outFields": "GEOID,NAME",
                "f": "geojson",
            }
            resp = requests.get(tiger_url, params=params, timeout=20)
            resp.raise_for_status()

            tracts_gdf = gpd.read_file(json.dumps(resp.json()), driver="GeoJSON")
            if len(tracts_gdf) == 0:
                raise Exception(f"No census tracts found for {city_query} area.")

            tracts_in_city = gpd.clip(tracts_gdf, city_gdf)
            if len(tracts_in_city) == 0:
                print(f"[CityOrchestrator] Clip returned 0 tracts — using unclipped tracts.")
                tracts_in_city = tracts_gdf

            # ── 3. Filter by income (skip parks/water with no census data) ────
            print(f"[CityOrchestrator] Fetching income data for {len(tracts_in_city)} tracts...")
            income_map: Dict[str, int] = {}
            valid_tracts = []

            tracts_in_city["STATE"]  = tracts_in_city["GEOID"].str[:2]
            tracts_in_city["COUNTY"] = tracts_in_city["GEOID"].str[2:5]

            for (st, co), group in tracts_in_city.groupby(["STATE", "COUNTY"]):
                try:
                    c_resp = requests.get(
                        "https://api.census.gov/data/2021/acs/acs5",
                        params={"get": "B19013_001E", "for": "tract:*", "in": f"state:{st} county:{co}"},
                        timeout=10,
                    )
                    if c_resp.status_code == 200:
                        rows = c_resp.json()
                        county_map = {
                            f"{st}{co}{r[3]}": int(r[0])
                            for r in rows[1:]
                            if r[0] and r[0] != "-666666666" and int(r[0]) > 0
                        }
                        income_map.update(county_map)
                        print(f"[CityOrchestrator] County {st}{co}: {len(county_map)} tract incomes")
                        for _, t in group.iterrows():
                            if t["GEOID"] in income_map:
                                valid_tracts.append(t)
                except Exception as e:
                    print(f"[CityOrchestrator] Income fetch error for {st}{co}: {e}")

            with self._lock:
                self._jobs[job_id]["income_map"] = income_map
            print(f"[CityOrchestrator] income_map total: {len(income_map)} entries, valid tracts: {len(valid_tracts)}")

            tracts_to_process = (
                gpd.GeoDataFrame(valid_tracts, crs=tracts_in_city.crs)
                if valid_tracts
                else tracts_in_city
            )

            # ── 4. Apply pilot cap ────────────────────────────────────────────
            if max_tracts and max_tracts > 0:
                print(f"[CityOrchestrator] Pilot mode: capping to {max_tracts} tracts.")
                tracts_to_process = tracts_to_process.head(max_tracts)

            total_tracts    = len(tracts_to_process)

            # ── Pre-count actual sample points using the real interval thinning ──
            # This is what the UI displays as the denominator — must match actual fetches.
            city_slug    = city_query.split(",")[0].lower()
            archive_root = self._gsv_service.cache_dir.parent / "archive" / city_slug
            est_total_pts = 0
            for _, t in tracts_to_process.iterrows():
                pts = self._get_sample_points(t["GEOID"], city_query, city_slug, interval_m)
                est_total_pts += len(pts)
            est_total_imgs = est_total_pts * 2   # L + R per point


            with self._lock:
                self._jobs[job_id]["total_tracts"]           = total_tracts
                self._jobs[job_id]["estimated_total_images"] = est_total_imgs
                self._jobs[job_id]["status"]                 = "running"

            print(f"[CityOrchestrator] Processing {total_tracts} tracts. Est. images: {est_total_imgs}")

            # ── 5. Build a lookup of all EXISTING archived images for proximity fallback ──
            # city_slug and archive_root already set during pre-count above
            existing_archive: List[Dict] = self._scan_existing_archive(archive_root)
            print(f"[CityOrchestrator] Existing archive: {len(existing_archive)} images on disk.")


            # ── 6. Tract-by-tract acquisition ─────────────────────────────────
            consecutive_failures = 0  # global backoff counter

            for idx, (_, tract) in enumerate(tracts_to_process.iterrows()):
                geoid = tract["GEOID"]
                with self._lock:
                    self._jobs[job_id]["current_geoid"] = geoid
                    self._jobs[job_id]["progress"]       = round((idx / total_tracts) * 100, 1)

                try:
                    sample_pts = self._get_sample_points(
                        geoid, city_query, city_slug, interval_m
                    )

                    if not sample_pts:
                        print(f"[CityOrchestrator] SKIP {geoid}: no corridor or road samples found.")
                        with self._lock:
                            self._jobs[job_id]["completed_tracts"] += 1
                        continue

                    for pt in sample_pts:
                        base_heading = pt.get("heading", 0)

                        for side_offset, side_label in [(-90, "L"), (90, "R")]:
                            heading = (base_heading + side_offset) % 360

                            archive_path = self._gsv_service.get_archive_path(
                                pt["lat"], pt["lng"], heading,
                                city=city_slug, geoid=geoid,
                            )

                            # ── Dedup: already on disk → count & skip ─────────
                            if archive_path.exists():
                                print(f"[CityOrchestrator] SKIP (exists): {archive_path.name}")
                                with self._lock:
                                    self._jobs[job_id]["images_archived"] += 1
                                continue

                            if cache_only:
                                # Try proximity fallback before giving up
                                fallback = self._find_proximity_fallback(
                                    pt["lat"], pt["lng"], existing_archive
                                )
                                if fallback:
                                    print(f"[CityOrchestrator] PROXIMITY FALLBACK for {pt['lat']:.5f},{pt['lng']:.5f} → {fallback['path'].name}")
                                    img_b64 = fallback["img_b64"]
                                else:
                                    continue
                            else:
                                # ── Live GSV fetch with exponential backoff ───
                                img_b64 = None
                                delay   = BACKOFF_BASE_S
                                for attempt in range(1, MAX_RETRIES + 1):
                                    try:
                                        img_b64 = self._gsv_service.fetch_and_archive_image(
                                            lat=pt["lat"],
                                            lng=pt["lng"],
                                            heading=heading,
                                            city=city_slug,
                                            geoid=geoid,
                                        )
                                        consecutive_failures = 0
                                        break
                                    except Exception as fetch_err:
                                        err_str = str(fetch_err).lower()
                                        is_rate_limit = "429" in err_str or "quota" in err_str or "rate" in err_str or "503" in err_str
                                        if is_rate_limit:
                                            wait = min(delay * (2 ** (attempt - 1)), BACKOFF_MAX_S)
                                            print(f"[CityOrchestrator] ⚠ Rate limit hit — backing off {wait:.1f}s (attempt {attempt}/{MAX_RETRIES})")
                                            time.sleep(wait)
                                            consecutive_failures += 1
                                        else:
                                            print(f"[CityOrchestrator] Fetch error ({attempt}/{MAX_RETRIES}): {fetch_err}")
                                            time.sleep(delay)
                                            break

                                # If GSV returned nothing, try proximity fallback
                                if img_b64 is None:
                                    fallback = self._find_proximity_fallback(
                                        pt["lat"], pt["lng"], existing_archive
                                    )
                                    if fallback:
                                        print(f"[CityOrchestrator] PROXIMITY FALLBACK (no GSV coverage) for {pt['lat']:.5f},{pt['lng']:.5f}")
                                        img_b64 = fallback["img_b64"]

                                # Polite rate limiting — slow down if hitting errors
                                extra = min(consecutive_failures * 0.5, 5.0)
                                time.sleep(RATE_DELAY_S + extra)

                            # ── Record fetched image ──────────────────────────
                            income       = income_map.get(geoid[:11], 0)
                            income_label = f"${income:,}" if income > 0 else "Unknown"
                            pt_lat_s     = str(pt["lat"])
                            pt_lng_s     = str(pt["lng"])
                            sample_id    = f"s_{hashlib.md5((pt_lat_s + '_' + pt_lng_s).encode()).hexdigest()[:8]}"
                            image_id     = f"img_{hashlib.md5((pt_lat_s + '_' + pt_lng_s + '_' + str(side_offset)).encode()).hexdigest()[:8]}"

                            # Persist tract metadata once per tract
                            meta_dir  = archive_root / geoid
                            meta_path = meta_dir / "tract_metadata.json"
                            if not meta_path.exists():
                                meta_dir.mkdir(parents=True, exist_ok=True)
                                with open(meta_path, "w") as mf:
                                    json.dump({"geoid": geoid, "income": income, "income_label": income_label, "city": city_query}, mf, indent=2)

                            with self._lock:
                                self._jobs[job_id]["images_archived"] += 1
                                if img_b64:
                                    img_entry = {
                                        "image_b64":    img_b64,
                                        "lat":          pt["lat"],
                                        "lng":          pt["lng"],
                                        "side":         side_label,
                                        "geoid":        geoid,
                                        "income":       income,
                                        "income_label": income_label,
                                        "sample_id":    sample_id,
                                        "image_id":     image_id,
                                        "is_archived":  True,
                                    }
                                    self._jobs[job_id]["recent_images"].append(img_entry)
                                    # Keep a rolling window — not all-time (memory)
                                    if len(self._jobs[job_id]["recent_images"]) > RECENT_IMG_WINDOW:
                                        self._jobs[job_id]["recent_images"].pop(0)
                                    # Add to local cache so future proximity lookups work immediately
                                    existing_archive.append({
                                        "lat": pt["lat"], "lng": pt["lng"],
                                        "path": archive_path, "img_b64": img_b64,
                                    })

                except Exception as e:
                    print(f"[CityOrchestrator] Error in tract {geoid}: {e}")
                    import traceback; traceback.print_exc()
                    continue

                with self._lock:
                    self._jobs[job_id]["completed_tracts"] += 1

            # ── 7. Mark complete ──────────────────────────────────────────────
            with self._lock:
                self._jobs[job_id]["status"]   = "completed"
                self._jobs[job_id]["progress"] = 100
                self._jobs[job_id]["end_time"] = time.time()

            total = self._jobs[job_id]["images_archived"]
            elapsed = time.time() - start_t
            print(f"[CityOrchestrator] ✅ Job {job_id} done. {total} images in {elapsed:.1f}s.")

        except Exception as e:
            print(f"[CityOrchestrator] Fatal error in job {job_id}: {e}")
            import traceback; traceback.print_exc()
            with self._lock:
                self._jobs[job_id]["status"] = "failed"
                self._jobs[job_id]["error"]  = str(e)

    # ── Helpers ───────────────────────────────────────────────────────────────

    def _get_sample_points(
        self,
        geoid: str,
        city_query: str,
        city_slug: str,
        interval_m: int = 50,
    ) -> List[Dict]:
        """
        Returns sample points for a census tract, thinned so consecutive points
        are at least `interval_m` metres apart.
        Priority: corridor poi_analysis.json → empty list (no OSMnx fallback here).
        """
        cache_key = f"{geoid}_interval{interval_m}"
        if cache_key in self._tract_cache:
            return self._tract_cache[cache_key]

        archive_root      = self._gsv_service.cache_dir.parent / "archive" / city_slug
        poi_analysis_path = archive_root / geoid / "poi_analysis.json"
        sample_pts: List[Dict] = []

        # Corridor sample points from CensusPOIScanner output
        if poi_analysis_path.exists():
            try:
                with open(poi_analysis_path) as f:
                    poi_data = json.load(f)
                all_pts = poi_data.get("sample_points", [])
                if all_pts:
                    # Thin by interval — keep points ≥ interval_m apart
                    kept = [all_pts[0]]
                    for p in all_pts[1:]:
                        d = _haversine_m(kept[-1]["lat"], kept[-1]["lng"], p["lat"], p["lng"])
                        if d >= interval_m:
                            kept.append(p)
                    sample_pts = kept
                    n_corridors = len(poi_data.get("commercial_corridors", []))
                    print(f"[CityOrchestrator] ✓ Corridor: {len(all_pts)} raw pts → {len(sample_pts)} at {interval_m}m interval / {n_corridors} corridors for {geoid}")
            except Exception as e:
                print(f"[CityOrchestrator] poi_analysis read error for {geoid}: {e}")

        if not sample_pts:
            print(f"[CityOrchestrator] ⚠ No corridor data for {geoid} — skipping tract.")

        self._tract_cache[cache_key] = sample_pts
        return sample_pts


    def _scan_existing_archive(self, archive_root: Path) -> List[Dict]:
        """
        Walks the archive directory and builds a lightweight index of
        {lat, lng, path} for all existing .webp files.
        Used for proximity fallback lookups.
        """
        index = []
        if not archive_root.exists():
            return index
        for webp in archive_root.rglob("*.webp"):
            # Filename convention: {lat}_{lng}_{heading}.webp
            stem = webp.stem
            parts = stem.split("_")
            if len(parts) >= 3:
                try:
                    lat = float(parts[0])
                    lng = float(parts[1])
                    index.append({"lat": lat, "lng": lng, "path": webp, "img_b64": None})
                except ValueError:
                    pass
        return index

    def _find_proximity_fallback(
        self,
        lat: float,
        lng: float,
        existing_archive: List[Dict],
        radius_m: float = FALLBACK_RADIUS_M,
    ) -> Optional[Dict]:
        """
        Returns the nearest archived image within `radius_m` metres, or None.
        img_b64 is loaded lazily from disk only when needed.
        """
        best = None
        best_dist = float("inf")
        for entry in existing_archive:
            d = _haversine_m(lat, lng, entry["lat"], entry["lng"])
            if d < best_dist and d <= radius_m:
                best_dist = d
                best = entry

        if best and best["img_b64"] is None:
            # Lazy-load the image bytes from disk
            try:
                import base64
                best["img_b64"] = base64.b64encode(best["path"].read_bytes()).decode()
            except Exception as e:
                print(f"[CityOrchestrator] Proximity fallback read error: {e}")
                return None

        return best


city_orchestrator = CityOrchestrator()
