import requests
import json

def test_typology_recommendation():
    print("\n[Test] Typology Recommendation...")
    url = "http://localhost:8000/analysis/typology/recommend"
    payload = {
        "site_context": {
            "lat": -1.2921,
            "lng": 36.8219,
            "wind_direction": 45,
            "program": {"counts": {"residential": 50, "commercial": 20}}
        },
        "templates": [
            {"id": "res_high", "name": "Residential High-Rise", "description": "Dense living."},
            {"id": "off_btq", "name": "Boutique Office", "description": "Small scale work."}
        ]
    }
    res = requests.post(url, json=payload)
    print(json.dumps(res.json(), indent=2))

def test_massing_generation():
    print("\n[Test] Dynamic Massing Generation...")
    url = "http://localhost:8000/analysis/massing/generate"
    payload = {
        "site_context": {
            "lat": -1.2921,
            "lng": 36.8219,
            "wind_direction": 45
        },
        "program_data": {
            "id": "res_high",
            "name": "Residential High-Rise"
        }
    }
    res = requests.post(url, json=payload)
    data = res.json()
    print(f"Generated {len(data['options'])} options.")
    for opt in data['options']:
        print(f"- {opt['name']}: {opt['parameters']['massing_type']} (Coverage: {opt['parameters']['coverage']}, Frag: {opt['parameters']['fragmentation']})")

if __name__ == "__main__":
    test_typology_recommendation()
    test_massing_generation()
