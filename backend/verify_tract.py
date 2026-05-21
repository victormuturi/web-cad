import asyncio
import os
import json
import osmnx as ox
import geopandas as gpd
from shapely.geometry import Point
import requests

# Mock GSV Service that doesn't actually call APIs
class MockGSVService:
    def bearing(self, p1, p2):
        return 0 # Placeholder

async def verify_one_tract(city_query="Boston, MA", samples_per_tract=25):
    print(f"--- VERIFYING SAMPLING LOGIC FOR {city_query} ---")
    
    # 1. Get City Boundary
    print(f"[1/4] Geocoding {city_query}...")
    city_gdf = ox.geocode_to_gdf(city_query)
    bbox = city_gdf.total_bounds
    
    # 2. Get Tracts
    print(f"[2/4] Fetching Census Tracts for area...")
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
    tracts_gdf = gpd.read_file(json.dumps(resp.json()), driver='GeoJSON')
    tracts_in_city = gpd.clip(tracts_gdf, city_gdf)
    
    if len(tracts_in_city) == 0:
        print("Error: No tracts found.")
        return

    # Find a tract with roads
    target_tract = None
    G = None
    for _, tract in tracts_in_city.iterrows():
        print(f"Checking tract {tract['GEOID']} for roads...")
        try:
            G = ox.graph_from_polygon(tract.geometry, network_type="drive", simplify=True)
            if G and len(G.edges()) > 0:
                target_tract = tract
                break
        except:
            continue
    
    if target_tract is None:
        print("Error: Could not find any tracts with road networks in the city bounds.")
        return

    geoid = target_tract['GEOID']
    print(f"Selected Test Tract: {geoid} ({target_tract['NAME']})")

    edges = ox.graph_to_gdfs(G, nodes=False)
    total_len = edges['length'].sum()
    print(f"Total Road Length in Tract: {total_len:.2f} meters")

    sample_pts = []
    pts_to_add = samples_per_tract
    processed_roads = set()
    
    # Deduplication logic (same as city_orchestrator.py)
    sorted_edges = edges.sort_values(by='length', ascending=False)
    
    print(f"[4/4] Running Sampling Logic (Deduplicated, Dual-POV)...")
    for idx, edge in sorted_edges.iterrows():
        if pts_to_add <= 0: break
        
        # Deduplicate bidirectional roads
        u, v = None, None
        if isinstance(idx, tuple) and len(idx) >= 2:
            u, v = idx[0], idx[1]
            road_key = tuple(sorted((u, v)))
            if road_key in processed_roads: continue
            processed_roads.add(road_key)

        geom = edge.geometry
        if not geom or geom.length == 0: continue
        
        edge_len = edge['length']
        num_on_edge = max(1, round((edge_len / total_len) * samples_per_tract))
        num_on_edge = min(num_on_edge, pts_to_add)
        
        for i in range(1, num_on_edge + 1):
            pt = geom.interpolate(i / (num_on_edge + 1), normalized=True)
            sample_pts.append({"lat": pt.y, "lng": pt.x})
            pts_to_add -= 1

    # Final Calculation
    points_found = len(sample_pts)
    total_images = points_found * 2 # Left & Right
    
    print("\n--- VERIFICATION REPORT ---")
    print(f"Tract GEOID:      {geoid}")
    print(f"Points Sampled:   {points_found}")
    print(f"GSV POV Views:    Left & Right (Dual)")
    print(f"Images to Fetch:  {total_images}")
    print(f"API Cost Est:     ${(total_images * 0.007):.2f} (Static API rate)")
    print(f"Estimated Time:   {(total_images * 0.2):.1f} seconds (@ 5 img/sec)")
    print("--------------------------")
    print("STATUS: Sampling engine is READY. No actual API calls were made.")

if __name__ == "__main__":
    asyncio.run(verify_one_tract())
