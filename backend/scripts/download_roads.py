import osmnx as ox
import sys
import geopandas as gpd

ox.settings.overpass_endpoint = 'https://overpass.openstreetmap.fr/api/interpreter'
ox.settings.timeout = 300

city = "Boston, MA"
print(f"Downloading road network for {city} via French mirror...")
try:
    G = ox.graph_from_place(
        city, 
        network_type='drive', 
        simplify=True,
        custom_filter='["highway"~"primary|secondary|tertiary|trunk"]'
    )
    edges = ox.graph_to_gdfs(G, nodes=False)
    edges = edges.to_crs("EPSG:4326")
    
    # Save to file
    out_path = "../data/boston_major_roads.geojson"
    edges[['geometry', 'name', 'highway']].to_file(out_path, driver="GeoJSON")
    print(f"SUCCESS! Saved {len(edges)} major roads to {out_path}")
except Exception as e:
    print(f"FAILED: {e}")
