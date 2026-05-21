import os
import json
import math
import requests
import threading
import osmnx as ox
import geopandas as gpd
from pathlib import Path
from typing import Dict, List, Optional, Generator
from shapely.geometry import LineString, Point
from gsv_service import GSVService

class CityOrchestrator:
    """
    Manages large-scale urban analytics by breaking cities down into Census Tracts
    and orchestrating background batch archiving of GSV imagery.
    """
    
    def __init__(self):
        self._gsv_service = GSVService()
        self._jobs: Dict[str, Dict] = {}
        self._tract_cache: Dict[str, List] = {} # Memoization for sampled points per GEOID
        self._lock = threading.Lock()

    def get_status(self, job_id: str) -> Optional[Dict]:
        with self._lock:
            return self._jobs.get(job_id)

    def start_city_archive(self, city_query: str = "Boston, MA", interval_m: int = 50, job_id: str = "boston_full", samples_per_tract: int = 20, cache_only: bool = False) -> str:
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
                "start_time": None,
                "recent_images": []
            }

        thread = threading.Thread(target=self._orchestrate_job, args=(city_query, interval_m, job_id, samples_per_tract, cache_only))
        thread.daemon = True
        thread.start()
        return job_id

    def _orchestrate_job(self, city_query: str, interval_m: int, job_id: str, samples_per_tract: int = 20, cache_only: bool = False):
        try:
            import time
            start_t = time.time()
            with self._lock:
                self._jobs[job_id]["start_time"] = start_t

            print(f"[CityOrchestrator] Starting job {job_id} for {city_query}")
            
            # 1. Geocode City Boundary
            city_gdf = ox.geocode_to_gdf(city_query)
            bbox = city_gdf.total_bounds
            
            # 2. Fetch Intersecting Census Tracts
            tiger_url = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Tracts_Blocks/MapServer/8/query"
            params = {
                "geometry": f"{bbox[0]},{bbox[1]},{bbox[2]},{bbox[3]}",
                "geometryType": "esriGeometryEnvelope",
                "spatialRel": "esriSpatialRelIntersects",
                "inSR": "4326",
                "outFields": "GEOID,NAME",
                "f": "geojson"
            }
            
            resp = requests.get(tiger_url, params=params, timeout=20)
            resp.raise_for_status()
            
            tracts_gdf = gpd.read_file(json.dumps(resp.json()), driver='GeoJSON')
            if len(tracts_gdf) == 0:
                raise Exception(f"No census tracts found for {city_query} area.")

            tracts_in_city = gpd.clip(tracts_gdf, city_gdf)
            
            if len(tracts_in_city) == 0:
                print(f"[CityOrchestrator] Warning: Clip returned 0 tracts. Using unclipped tracts for {city_query}.")
                tracts_in_city = tracts_gdf
            
            # Filter by income to avoid areas with no census data
            print(f"[CityOrchestrator] Fetching income data for {len(tracts_in_city)} tracts to filter...")
            income_found = 0
            valid_tracts = []
            income_map = {}  # Accumulate across ALL counties
            
            # Group tracts by state/county for efficient batch fetching
            tracts_in_city['STATE'] = tracts_in_city['GEOID'].str[:2]
            tracts_in_city['COUNTY'] = tracts_in_city['GEOID'].str[2:5]
            
            for (st, co), group in tracts_in_city.groupby(['STATE', 'COUNTY']):
                try:
                    c_url = "https://api.census.gov/data/2021/acs/acs5"
                    c_params = {"get": "B19013_001E", "for": "tract:*", "in": f"state:{st} county:{co}"}
                    c_resp = requests.get(c_url, params=c_params, timeout=10)
                    if c_resp.status_code == 200:
                        rows = c_resp.json()
                        # Use update() to ACCUMULATE, not overwrite
                        # Census API cols: [B19013_001E, state, county, tract]
                        # tract = row[3], state = row[1], county = row[2]
                        county_map = {f"{st}{co}{r[3]}": int(r[0]) for r in rows[1:] if r[0] and r[0] != '-666666666' and int(r[0]) > 0}
                        income_map.update(county_map)
                        print(f"[CityOrchestrator] County {st}{co}: loaded {len(county_map)} tract incomes")
                        for _, t in group.iterrows():
                            if t['GEOID'] in income_map:
                                valid_tracts.append(t)
                                income_found += 1
                except Exception as e:
                    print(f"[CityOrchestrator] Income fetch error for {st}{co}: {e}")
            
            # Store the FULL accumulated income_map before fallback check
            self._jobs[job_id]["income_map"] = income_map
            print(f"[CityOrchestrator] Total income_map entries: {len(income_map)}")

            if valid_tracts:
                tracts_to_process = gpd.GeoDataFrame(valid_tracts, crs=tracts_in_city.crs)
            else:
                tracts_to_process = tracts_in_city # Fallback if API fails entirely
            
            total_tracts = len(tracts_to_process)
            # 5 images per second limit (200ms delay)
            # Each point takes 2 images (L & R). Total images = total_points * 2.
            # Total estimated time = (total_points * 2) * 0.2 seconds.
            est_total_imgs = total_tracts * samples_per_tract * 2 
            
            with self._lock:
                self._jobs[job_id]["total_tracts"] = total_tracts
                self._jobs[job_id]["estimated_total_images"] = est_total_imgs
                self._jobs[job_id]["status"] = "running"
            
            print(f"[CityOrchestrator] Found {total_tracts} tracts with data. Estimated total images: {est_total_imgs}")

            # 3. Process Tract by Tract
            for idx, (_, tract) in enumerate(tracts_to_process.iterrows()):
                geoid = tract['GEOID']
                with self._lock:
                    self._jobs[job_id]["current_geoid"] = geoid
                    # Progress is weighted between tracts completed and images archived
                    tract_prog = idx / total_tracts
                    self._jobs[job_id]["progress"] = round(tract_prog * 100, 1)
                
                try:
                    # 3.0 Check Income Data (Optional: We could fetch this first, or rely on a passed map)
                    # For simplicity, we'll try to fetch it if we want to follow the "skip if no data" rule
                    # But if we want to be fast, we skip this and fetch everyone. 
                    # The user explicitly asked to avoid image fetching in areas where there is no census data.
                    
                    # Memoization: Check if we already sampled this tract
                    cache_key = f"{geoid}_{samples_per_tract}"
                    if cache_key in self._tract_cache:
                        print(f"[CityOrchestrator] Using cached points for tract {geoid}")
                        sample_pts = self._tract_cache[cache_key]
                    else:
                        # Commercial corridor focus: primary + secondary + tertiary only
                        # Avoids residential house facades for Color of Capital research
                        G = ox.graph_from_polygon(
                            tract.geometry, 
                            network_type="drive", 
                            simplify=True,
                            custom_filter='["highway"~"primary|secondary|tertiary|tertiary_link|trunk|trunk_link"]'
                        )
                        if not G or len(G.edges()) == 0: continue
                        
                        edges = ox.graph_to_gdfs(G, nodes=False)
                        total_len = edges['length'].sum() if 'length' in edges else 1
                        
                        sample_pts = []
                        pts_to_add = samples_per_tract
                        
                        # Distribute samples_per_tract across edges
                        # Sort by length descending
                        sorted_edges = edges.sort_values(by='length', ascending=False) if 'length' in edges else edges
                        
                        processed_roads = set()
                        for idx, edge in sorted_edges.iterrows():
                            if pts_to_add <= 0: break
                            
                            # Road Deduplication: Only one direction of a street per pass
                            u, v = None, None
                            if isinstance(idx, tuple) and len(idx) >= 2:
                                u, v = idx[0], idx[1]
                                road_key = tuple(sorted((u, v)))
                                if road_key in processed_roads: continue
                                processed_roads.add(road_key)

                            geom = edge.geometry
                            if not geom or geom.length == 0: continue
                            
                            edge_len = edge['length'] if 'length' in edge else geom.length
                            num_on_edge = max(1, round((edge_len / total_len) * samples_per_tract))
                            num_on_edge = min(num_on_edge, pts_to_add)
                            
                            for i in range(1, num_on_edge + 1):
                                pt = geom.interpolate(i / (num_on_edge + 1), normalized=True)
                                
                                # Calculate tangent bearing more robustly
                                pos = i / (num_on_edge + 1)
                                p_prev = geom.interpolate(max(0, pos - 0.01), normalized=True)
                                p_next = geom.interpolate(min(1, pos + 0.01), normalized=True)
                                
                                if p_prev.distance(p_next) > 0:
                                    bearing = self._gsv_service.bearing(
                                        {"lat": p_prev.y, "lng": p_prev.x}, 
                                        {"lat": p_next.y, "lng": p_next.x}
                                    )
                                else:
                                    bearing = 0 # Fallback if segment is zero length
                                
                                sample_pts.append({"lat": pt.y, "lng": pt.x, "heading": bearing})
                                pts_to_add -= 1

                        self._tract_cache[cache_key] = sample_pts
                    
                    for pt in sample_pts:
                        # Batch archive L & R
                        for side_offset in [-90, 90]:
                            heading = (pt["heading"] + side_offset) % 360
                            print(f"[CityOrchestrator] Sampling point: {pt['lat']:.6f}, {pt['lng']:.6f} | Bearing: {bearing:.1f}")
                            
                            import hashlib
                            sample_id = f"s_{hashlib.md5(f'{pt['lat']}_{pt['lng']}'.encode()).hexdigest()[:8]}"
                            image_id = f"img_{hashlib.md5(f'{pt['lat']}_{pt['lng']}_{side_offset}'.encode()).hexdigest()[:8]}"
                            
                            # Income lookup: use first 11 chars of 12-char block group GEOID
                            income = self._jobs[job_id].get("income_map", {}).get(geoid[:11], 0)
                            income_label = f"${income:,}" if income > 0 else "Unknown"

                            # Save tract-level metadata if it doesn't exist
                            import os
                            meta_dir = self._gsv_service.cache_dir.parent / "archive" / city_query.split(",")[0].lower() / geoid
                            meta_path = meta_dir / "tract_metadata.json"
                            if not meta_path.exists():
                                meta_dir.mkdir(parents=True, exist_ok=True)
                                with open(meta_path, "w") as f:
                                    json.dump({
                                        "geoid": geoid,
                                        "income": income,
                                        "income_label": income_label,
                                        "city": city_query
                                    }, f, indent=4)

                            # Compute archive path for both the skip-exists check and cache gate
                            archive_path = self._gsv_service.get_archive_path(
                                pt["lat"], pt["lng"], heading,
                                city=city_query.split(",")[0], geoid=geoid
                            )

                            # CACHE-ONLY gate: if enabled, never call the API
                            if archive_path.exists():
                                with self._lock:
                                    self._jobs[job_id]["images_archived"] += 1
                                print(f"[CityOrchestrator] SKIP (exists): {archive_path.name}")
                                continue

                            if cache_only:
                                # Cache mode: image not on disk, skip silently
                                print(f"[CityOrchestrator] CACHE MODE: no disk image for {archive_path.name}, skipping")
                                continue

                            # Live mode: fetch from Google API
                            img_b64 = self._gsv_service.fetch_and_archive_image(
                                lat=pt["lat"],
                                lng=pt["lng"],
                                heading=heading,
                                city=city_query.split(",")[0],
                                geoid=geoid
                            )
                            # Rate limiting: ~5 images per second (0.2s delay)
                            import time
                            time.sleep(0.2)
                            
                            with self._lock:
                                self._jobs[job_id]["images_archived"] += 1
                                if img_b64:
                                    img_data = {
                                        "image_b64": img_b64,
                                        "lat": pt["lat"],
                                        "lng": pt["lng"],
                                        "side": "L" if side_offset == -90 else "R",
                                        "geoid": geoid,
                                        "income": income,
                                        "income_label": income_label,
                                        "sample_id": sample_id,
                                        "image_id": image_id,
                                        "is_archived": True
                                    }
                                    self._jobs[job_id]["recent_images"].append(img_data)
                                    if len(self._jobs[job_id]["recent_images"]) > 16:
                                        self._jobs[job_id]["recent_images"].pop(0)
                            
                except Exception as e:
                    print(f"[CityOrchestrator] Error in tract {geoid}: {e}")
                    continue

                with self._lock:
                    self._jobs[job_id]["completed_tracts"] += 1

            with self._lock:
                self._jobs[job_id]["status"] = "completed"
                self._jobs[job_id]["progress"] = 100
                self._jobs[job_id]["end_time"] = time.time()
                
            print(f"[CityOrchestrator] Job {job_id} completed. Total images archived: {self._jobs[job_id]['images_archived']}")

        except Exception as e:
            print(f"[CityOrchestrator] Fatal error in job {job_id}: {e}")
            with self._lock:
                self._jobs[job_id]["status"] = "failed"
                self._jobs[job_id]["error"] = str(e)

city_orchestrator = CityOrchestrator()
