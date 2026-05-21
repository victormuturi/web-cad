"""
scripts/download_tokyo_roads.py
=================================
Pre-downloads road network data for Tokyo and surrounding cities as local
GraphML files. The porosity backend can then load from disk via OSMnx's
cache, completely bypassing live Overpass queries.

Run once:
    cd backend && source venv/bin/activate
    python scripts/download_tokyo_roads.py

Output directory: backend/data/road_networks/
"""

import os
import sys
import time

# Add backend to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import osmnx as ox

# ── Output directory ──────────────────────────────────────────────────────────
OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "road_networks")
os.makedirs(OUT_DIR, exist_ok=True)

# Configure OSMnx to cache requests and use a longer timeout
ox.settings.use_cache = True
ox.settings.log_console = True
ox.settings.timeout = 180

# ── Cities to download ────────────────────────────────────────────────────────
# (name, place_query, network_type, dist_km_note)
CITIES = [
    ("shinagawa", "Shinagawa City, Tokyo, Japan", "all"),
    ("shibuya",   "Shibuya City, Tokyo, Japan",   "all"),
    ("shinjuku",  "Shinjuku City, Tokyo, Japan",  "all"),
]

def download_city(slug: str, query: str, network_type: str) -> bool:
    out_path = os.path.join(OUT_DIR, f"{slug}.graphml")
    if os.path.exists(out_path):
        size_mb = os.path.getsize(out_path) / 1_048_576
        print(f"  [SKIP] {slug} already exists ({size_mb:.1f} MB)")
        return True
    print(f"\n[→] Downloading: {query} ({network_type})")
    try:
        G = ox.graph_from_place(query, network_type=network_type, simplify=True)
        ox.save_graphml(G, filepath=out_path)
        size_mb = os.path.getsize(out_path) / 1_048_576
        print(f"  [✓] Saved {slug}.graphml  ({G.number_of_nodes()} nodes, {G.number_of_edges()} edges, {size_mb:.1f} MB)")
        return True
    except Exception as e:
        print(f"  [✗] Failed: {e}")
        return False

if __name__ == "__main__":
    print(f"Saving GraphML files to: {OUT_DIR}\n")
    ok, fail = 0, 0
    for slug, query, ntype in CITIES:
        if download_city(slug, query, ntype):
            ok += 1
        else:
            fail += 1
        time.sleep(2)  # be polite to OSM servers

    print(f"\n{'='*60}")
    print(f"Done: {ok} downloaded, {fail} failed")
    print(f"Files in: {OUT_DIR}")
    print("\nNext step: update network.py to load from local GraphML files")
    print("  → get_osmnx_graph() should call ox.load_graphml() when a matching file exists")
