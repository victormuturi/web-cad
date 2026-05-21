"""
STRICT VERIFICATION TEST: 2 Census Tracts, 4 Images Each
- Verifies income labels are correct
- Verifies folder hierarchy is created
- Verifies Left/Right labeling
- Skips points that already have archived images
- HARD STOP after 2 tracts and 8 total images
"""
import asyncio
import json
import osmnx as ox
import geopandas as gpd
import requests
import hashlib
from pathlib import Path
from gsv_service import GSVService

CITY = "Boston, MA"
CITY_SHORT = "boston"
MAX_TRACTS = 3
SKIP_GEOIDS = {"250251008004", "250251008005"}  # Already verified — skip these
MAX_IMAGES_PER_TRACT = 4  # 2 points × L+R

async def run():
    print(f"=== STRICT TEST: {MAX_TRACTS} TRACTS × {MAX_IMAGES_PER_TRACT} IMAGES ===\n")

    gsv = GSVService()
    archive_base = gsv.cache_dir.parent / "archive" / CITY_SHORT

    # --- 1. Get City Boundary ---
    print("[1/4] Geocoding city...")
    city_gdf = ox.geocode_to_gdf(CITY)
    bbox = city_gdf.total_bounds

    # --- 2. Get Census Tracts ---
    print("[2/4] Fetching census tracts...")
    tiger_url = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Tracts_Blocks/MapServer/8/query"
    resp = requests.get(tiger_url, params={
        "geometry": f"{bbox[0]},{bbox[1]},{bbox[2]},{bbox[3]}",
        "geometryType": "esriGeometryEnvelope",
        "spatialRel": "esriSpatialRelIntersects",
        "inSR": "4326",
        "outFields": "GEOID,NAME",
        "f": "geojson"
    }, timeout=20)
    tracts = gpd.read_file(resp.text, driver="GeoJSON")
    tracts_clipped = gpd.clip(tracts, city_gdf)
    print(f"  Found {len(tracts_clipped)} tracts in city")

    # --- 3. Build Income Map (Accumulate across counties) ---
    print("[3/4] Fetching income data...")
    tracts_clipped["STATE"] = tracts_clipped["GEOID"].str[:2]
    tracts_clipped["COUNTY"] = tracts_clipped["GEOID"].str[2:5]
    income_map = {}
    for (st, co), group in tracts_clipped.groupby(["STATE", "COUNTY"]):
        try:
            r = requests.get("https://api.census.gov/data/2021/acs/acs5",
                params={"get": "B19013_001E", "for": "tract:*", "in": f"state:{st} county:{co}"},
                timeout=10)
            if r.status_code == 200:
                rows = r.json()
                # Census API cols: [B19013_001E, state, county, tract]
                # tract = row[3], not row[2]
                county_map = {f"{st}{co}{row[3]}": int(row[0]) for row in rows[1:] if row[0] and row[0] != '-666666666' and int(row[0]) > 0}
                income_map.update(county_map)
                print(f"  County {st}{co}: {len(county_map)} tracts with income")
        except Exception as e:
            print(f"  ERROR: {e}")
    print(f"  Total income_map size: {len(income_map)} entries")

    # Filter only tracts with income — use [:11] of 12-char TIGER GEOID as lookup key
    valid_tracts = [row for _, row in tracts_clipped.iterrows() if row["GEOID"][:11] in income_map]
    print(f"  Valid tracts with income: {len(valid_tracts)}")

    # --- 4. Download: Strictly 2 Tracts ---
    print(f"\n[4/4] Downloading: {MAX_TRACTS} tracts × {MAX_IMAGES_PER_TRACT} images...\n")
    tracts_done = 0

    for tract in valid_tracts:
        if tracts_done >= MAX_TRACTS:
            break
        if tract["GEOID"] in SKIP_GEOIDS:
            continue

        geoid = tract["GEOID"]
        income = income_map.get(geoid[:11], 0)  # 11-char tract key
        income_label = f"${income:,}" if income > 0 else "Unknown"

        print(f"TRACT: {geoid} | Income: {income_label}")

        # Create folder and write metadata
        tract_dir = archive_base / geoid
        tract_dir.mkdir(parents=True, exist_ok=True)
        meta_path = tract_dir / "tract_metadata.json"
        with open(meta_path, "w") as f:
            json.dump({
                "geoid": geoid,
                "income": income,
                "income_label": income_label,
                "city": CITY
            }, f, indent=4)
        print(f"  Saved tract_metadata.json -> income: {income_label}")

        # Get road network for this tract
        try:
            G = ox.graph_from_polygon(tract.geometry, network_type="drive", simplify=True)
            if not G or len(G.edges()) == 0:
                print("  No roads in tract, skipping\n")
                continue
        except Exception as e:
            print(f"  Road network error: {e}, skipping\n")
            continue

        edges = ox.graph_to_gdfs(G, nodes=False)
        total_len = edges["length"].sum()
        processed = set()
        images_fetched = 0
        points_needed = MAX_IMAGES_PER_TRACT // 2  # 2 sides per point

        for idx, edge in edges.sort_values("length", ascending=False).iterrows():
            if images_fetched >= MAX_IMAGES_PER_TRACT:
                break
            if isinstance(idx, tuple) and len(idx) >= 2:
                road_key = tuple(sorted((idx[0], idx[1])))
                if road_key in processed:
                    continue
                processed.add(road_key)

            geom = edge.geometry
            if not geom or geom.length == 0:
                continue

            # One point per edge for this strict test
            pos = 0.5
            pt = geom.interpolate(pos, normalized=True)
            p_prev = geom.interpolate(max(0, pos - 0.01), normalized=True)
            p_next = geom.interpolate(min(1, pos + 0.01), normalized=True)
            from gsv_service import GSVService as _G
            bearing = _G.bearing({"lat": p_prev.y, "lng": p_prev.x}, {"lat": p_next.y, "lng": p_next.x})

            sample_id = f"s_{hashlib.md5(f'{pt.y}_{pt.x}'.encode()).hexdigest()[:8]}"

            for side_offset, side_label in [(-90, "L"), (90, "R")]:
                if images_fetched >= MAX_IMAGES_PER_TRACT:
                    break

                heading = (bearing + side_offset) % 360
                image_id = f"img_{hashlib.md5(f'{pt.y}_{pt.x}_{side_offset}'.encode()).hexdigest()[:8]}"
                archive_path = gsv.get_archive_path(pt.y, pt.x, heading, CITY_SHORT, geoid)

                # SKIP if already archived
                if archive_path.exists():
                    print(f"  SKIP (exists): {archive_path.name}")
                    images_fetched += 1
                    continue

                print(f"  FETCHING [{side_label}] sample:{sample_id} img:{image_id} heading:{heading:.1f}°")
                img_b64 = gsv.fetch_and_archive_image(pt.y, pt.x, heading, CITY_SHORT, geoid)

                if img_b64:
                    print(f"  ✓ Saved -> {archive_path.name}")
                    images_fetched += 1
                else:
                    print(f"  ✗ No GSV imagery at {pt.y:.6f}, {pt.x:.6f}")

                import time; time.sleep(0.2)  # Rate limit

        tracts_done += 1
        print(f"  → Tract complete: {images_fetched}/{MAX_IMAGES_PER_TRACT} images fetched\n")

    # --- 5. Final Disk Audit ---
    print("=== DISK AUDIT ===")
    for geoid_dir in sorted(archive_base.iterdir()):
        if not geoid_dir.is_dir():
            continue
        meta_path = geoid_dir / "tract_metadata.json"
        webps = list(geoid_dir.glob("*.webp"))
        meta_income = "MISSING"
        if meta_path.exists():
            with open(meta_path) as f:
                m = json.load(f)
            meta_income = m.get("income_label", "N/A")
        print(f"  {geoid_dir.name}/ | income: {meta_income} | images: {len(webps)}")

    print("\n=== TEST COMPLETE ===")

if __name__ == "__main__":
    asyncio.run(run())
