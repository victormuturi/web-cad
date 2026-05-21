"""
build_shinagawa_streets.py
──────────────────────────
Extract Shinagawa ward streets from the Geofabrik Kanto shapefile.
Run once after kanto_roads.zip finishes downloading.

Usage:  cd /Users/omi/Desktop/CAD/backend && python scripts/build_shinagawa_streets.py
Output: backend/data/static/shinagawa_streets.geojson
"""

import os, sys, json, zipfile
from pathlib import Path

# ── Config ────────────────────────────────────────────────────────────────────
ZIP_PATH = Path(__file__).parent.parent / "data" / "static" / "kanto_roads.zip"
OUT_PATH = Path(__file__).parent.parent / "data" / "static" / "shinagawa_streets.geojson"

# Shinagawa ward approximate bounding box (WGS84)
# Generous bounds — the filter polygon below is the real clip
BBOX = dict(south=35.590, north=35.645, west=139.690, east=139.775)

# ── Imports ───────────────────────────────────────────────────────────────────
try:
    import geopandas as gpd
    from shapely.geometry import box
except ImportError:
    print("Installing geopandas…")
    import subprocess
    subprocess.check_call([sys.executable, "-m", "pip", "install", "geopandas", "-q"])
    import geopandas as gpd
    from shapely.geometry import box

# ── 1. Extract shapefile from zip ────────────────────────────────────────────
print(f"Reading {ZIP_PATH} …")
with zipfile.ZipFile(ZIP_PATH, 'r') as z:
    names = z.namelist()
    road_files = [n for n in names if "roads_free" in n]
    if not road_files:
        print("ERROR: No roads shapefile found. Contents:", names[:20])
        sys.exit(1)
    print(f"Found: {road_files}")
    extract_dir = ZIP_PATH.parent / "kanto_extracted"
    extract_dir.mkdir(exist_ok=True)
    for f in road_files:
        z.extract(f, extract_dir)

shp_path = extract_dir / next(f for f in road_files if f.endswith(".shp"))
print(f"Loading shapefile: {shp_path}")
gdf = gpd.read_file(shp_path)
print(f"Total Kanto roads: {len(gdf):,} features")

# ── 2. Clip to Shinagawa bbox ─────────────────────────────────────────────────
clip_box = box(BBOX["west"], BBOX["south"], BBOX["east"], BBOX["north"])
gdf_wgs = gdf.to_crs("EPSG:4326") if gdf.crs and gdf.crs.to_epsg() != 4326 else gdf
gdf_shin = gdf_wgs[gdf_wgs.intersects(clip_box)].copy()
print(f"Shinagawa clip: {len(gdf_shin):,} features")

# ── 3. Classify highway types ─────────────────────────────────────────────────
SOFT_TYPES    = {"footway", "path", "pedestrian", "cycleway", "steps",
                 "living_street", "track", "bridleway", "service"}
HARD_TYPES    = {"motorway", "motorway_link", "trunk", "trunk_link", "primary"}
VEHICLE_TYPES = {"secondary", "tertiary", "residential", "unclassified",
                 "secondary_link", "tertiary_link"}

# Geofabrik uses 'fclass' column for OSM highway tag
hw_col = "fclass" if "fclass" in gdf_shin.columns else "highway"

def classify(hw):
    hw = str(hw).lower()
    if hw in SOFT_TYPES:    return "soft"
    if hw in HARD_TYPES:    return "hard"
    if hw in VEHICLE_TYPES: return "vehicle"
    return "other"

gdf_shin["street_class"] = gdf_shin[hw_col].apply(classify)
gdf_shin["highway"]      = gdf_shin[hw_col]

# ── 4. Build GeoJSON ──────────────────────────────────────────────────────────
features = []
for _, row in gdf_shin.iterrows():
    geom = row.geometry
    if geom is None or geom.is_empty:
        continue
    # Extract coordinates
    if geom.geom_type == "LineString":
        coords = [[round(x, 6), round(y, 6)] for x, y in geom.coords]
    elif geom.geom_type == "MultiLineString":
        coords = [[round(x, 6), round(y, 6)] for ls in geom.geoms for x, y in ls.coords]
    else:
        continue

    if len(coords) < 2:
        continue

    features.append({
        "type": "Feature",
        "geometry": {"type": "LineString", "coordinates": coords},
        "properties": {
            "highway":      str(row.get(hw_col, "")),
            "street_class": row["street_class"],
            "name":         str(row.get("name", "")) or None,
        }
    })

geojson = {
    "type": "FeatureCollection",
    "features": features,
    "_meta": {
        "source": "Geofabrik Kanto extract",
        "bbox":   BBOX,
        "count":  len(features),
    }
}

OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
with open(OUT_PATH, "w", encoding="utf-8") as f:
    json.dump(geojson, f, ensure_ascii=False)

print(f"\n✅ Written {len(features):,} features → {OUT_PATH}")
print(f"   File size: {OUT_PATH.stat().st_size / 1024 / 1024:.1f} MB")
