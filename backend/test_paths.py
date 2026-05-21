import json, sys
from analysis_modules.street_facade_analysis import StreetFacadeAnalysisModule
m = SamRetailStreetsModule()

prebuilt = [{
  "type": "Feature",
  "geometry": {
    "type": "LineString",
    "coordinates": [[139.6503, 35.6762], [139.6504, 35.6763]]
  }
}]
segments = []
for feat in prebuilt:
    geom = feat.get("geometry", {})
    coords = geom.get("coordinates", [])
    if geom.get("type") == "LineString" and coords:
        segments.append([{"lat": c[1], "lng": c[0]} for c in coords])
print("Segments:", segments)
pts = m._sample_points_on_paths(segments, 20)
print("Points:", len(pts))
