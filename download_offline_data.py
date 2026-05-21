import os
import json
import requests

BOSTON_BBOX = "42.227,-71.191,42.403,-70.923"

OVERPASS_URLS = [
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass-api.de/api/interpreter"
]

POI_QUERY = f"""
[out:json][timeout:90];
(
  node["shop"]({BOSTON_BBOX});
  way["shop"]({BOSTON_BBOX});
  node["amenity"]({BOSTON_BBOX});
  way["amenity"]({BOSTON_BBOX});
  node["leisure"]({BOSTON_BBOX});
  way["leisure"]({BOSTON_BBOX});
);
out center;
"""

ROADS_QUERY = f"""
[out:json][timeout:90];
(
  way["highway"~"primary|secondary|tertiary|residential|unclassified|commercial|retail"]({BOSTON_BBOX});
);
out geom;
"""

def fetch_overpass(query, out_file):
    for url in OVERPASS_URLS:
        print(f"Trying {url}...")
        try:
            resp = requests.post(url, data={"data": query}, timeout=90)
            if resp.status_code == 200:
                data = resp.json()
                print(f"Success! {len(data.get('elements', []))} elements found.")
                
                # Convert Overpass JSON to a simple GeoJSON FeatureCollection
                features = []
                for el in data.get("elements", []):
                    tags = el.get("tags", {})
                    
                    if el["type"] in ["node", "way"]:
                        # For POIs (out center)
                        if "center" in el or "lat" in el:
                            lat = el.get("lat") or el.get("center", {}).get("lat")
                            lon = el.get("lon") or el.get("center", {}).get("lon")
                            features.append({
                                "type": "Feature",
                                "geometry": {"type": "Point", "coordinates": [lon, lat]},
                                "properties": {"id": el["id"], **tags}
                            })
                        # For Roads (out geom)
                        elif "geometry" in el:
                            coords = [[pt["lon"], pt["lat"]] for pt in el["geometry"]]
                            features.append({
                                "type": "Feature",
                                "geometry": {"type": "LineString", "coordinates": coords},
                                "properties": {"id": el["id"], **tags}
                            })
                
                fc = {"type": "FeatureCollection", "features": features}
                with open(out_file, "w") as f:
                    json.dump(fc, f)
                print(f"Saved to {out_file}")
                return True
            else:
                print(f"Failed with status {resp.status_code}")
        except Exception as e:
            print(f"Error: {e}")
    return False

if __name__ == "__main__":
    os.makedirs("backend/data", exist_ok=True)
    print("Fetching POIs...")
    fetch_overpass(POI_QUERY, "backend/data/boston_pois.geojson")
    print("Fetching Roads...")
    fetch_overpass(ROADS_QUERY, "backend/data/boston_roads.geojson")
