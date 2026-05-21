import json
with open('/Users/omi/Desktop/CAD/backend/data/boston_pois.geojson', 'r') as f:
    data = json.load(f)
for f in data.get('features', []):
    name = f.get('properties', {}).get('name', '').lower()
    if 'blick' in name or 'holmes building' in name or 'barron' in name:
        print(f"Name: {name}, Geometry: {f.get('geometry', {}).get('type')}")
