import geopandas as gpd
import urllib.request
import json
import os

# Updated URL with specific fields to avoid HTTP 400 Bad Request
url = "https://services.arcgis.com/sFnw0xNflKQ6JCEu/arcgis/rest/services/Boston_Street_Segments/FeatureServer/0/query?where=1%3D1&outFields=ST_NAME,ST_TYPE&outSR=4326&f=geojson"
out_path = "../data/boston_official_streets.geojson"

print(f"Downloading official Boston street segments from ArcGIS...")
try:
    urllib.request.urlretrieve(url, out_path)
    print(f"Downloaded to {out_path}")
    
    # Verify it loads
    gdf = gpd.read_file(out_path)
    print(f"SUCCESS! Loaded {len(gdf)} street segments.")
    
except Exception as e:
    print(f"FAILED: {e}")
