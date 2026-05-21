import osmnx as ox
import pandas as pd

def test_boundaries():
    lat, lng = -1.2921, 36.8219 # Nairobi
    
    print("Testing Level 4 (State/Province)...")
    try:
        tags = {'boundary': 'administrative', 'admin_level': '4'}
        gdf = ox.geometries_from_point((lat, lng), tags, dist=50000)
        print(f"Level 4 found: {len(gdf)} items")
        if not gdf.empty:
            print(gdf[['name', 'admin_level']].head())
    except Exception as e:
        print(f"Level 4 error: {e}")

    print("\nTesting Level 1-10 generic...")
    try:
        tags = {'boundary': 'administrative'}
        gdf = ox.geometries_from_point((lat, lng), tags, dist=50000)
        print(f"Generic found: {len(gdf)} items")
        if not gdf.empty:
             # filter for polygon types
            gdf = gdf[gdf.geometry.geom_type.isin(['Polygon', 'MultiPolygon'])]
            print(f"Polygons found: {len(gdf)}")
            if not gdf.empty:
                 print(gdf[['name', 'admin_level']].head(10))
    except Exception as e:
        print(f"Generic error: {e}")

if __name__ == "__main__":
    test_boundaries()
