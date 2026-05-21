import sys, json
sys.path.append("/Users/omi/Desktop/CAD/backend")
from analysis_modules.street_facade_analysis import StreetFacadeAnalysisModule

m = SamRetailStreetsModule()

payload = {
    "pois": [{"id": "test_poi", "lat": 42.3496, "lng": -71.0827}],
    "walk_m": 400,
    "sample_m": 20,
    "prebuilt_paths": [{
        "type": "Feature",
        "geometry": {
            "type": "LineString",
            "coordinates": [[-71.0827, 42.3496], [-71.0820, 42.3490]]
        }
    }]
}

for e in m.run(payload):
    print(e)
