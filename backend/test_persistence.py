import requests
import json
import uuid

BASE_URL = "http://localhost:8000"

def test_persistence():
    print("Testing Backend Persistence...")
    
    # 1. Health Check
    try:
        resp = requests.get(f"{BASE_URL}/health")
        print(f"Health Check: {resp.status_code} - {resp.json()}")
    except Exception as e:
        print(f"Server not running at {BASE_URL}. Start it first.")
        return

    # 2. Add a Search
    search_data = {
        "query": "Test Search",
        "lat": 40.7128,
        "lng": -74.0060
    }
    resp = requests.post(f"{BASE_URL}/searches", json=search_data)
    print(f"Add Search: {resp.status_code}")
    search_id = resp.json().get("id")

    # 3. Get Searches
    resp = requests.get(f"{BASE_URL}/searches")
    searches = resp.json()
    print(f"Get Searches: Found {len(searches)} searches")
    
    # 4. Add a Site
    site_id = str(uuid.uuid4())
    site_data = {
        "id": site_id,
        "name": "Integration Test Site",
        "points": [{"lat": 40.71, "lng": -74.01}, {"lat": 40.72, "lng": -74.01}, {"lat": 40.72, "lng": -74.02}],
        "center": {"lat": 40.715, "lng": -74.015},
        "area": 1000,
        "perimeter": 400,
        "analysis_data": {"roads": [], "pois": []}
    }
    resp = requests.post(f"{BASE_URL}/sites", json=site_data)
    print(f"Add Site: {resp.status_code}")

    # 5. Get Sites
    resp = requests.get(f"{BASE_URL}/sites")
    sites = resp.json()
    print(f"Get Sites: Found {len(sites)} sites")
    
    # 6. Update Site
    site_data["name"] = "Updated Test Site"
    resp = requests.post(f"{BASE_URL}/sites", json=site_data)
    print(f"Update Site: {resp.status_code} - {resp.json()['name']}")

    # 7. Delete Site
    resp = requests.delete(f"{BASE_URL}/sites/{site_id}")
    print(f"Delete Site: {resp.status_code}")
    
    # 8. Verify Deletion
    resp = requests.get(f"{BASE_URL}/sites")
    sites = resp.json()
    found = any(s['id'] == site_id for s in sites)
    print(f"Verification: Site deleted correctly? {not found}")

if __name__ == "__main__":
    test_persistence()
