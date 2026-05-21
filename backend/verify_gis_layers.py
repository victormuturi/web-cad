import requests
import json

BASE_URL = "http://localhost:8000"

def test_infra_endpoint():
    print(f"Testing Infrastructure Endpoint...")
    # New York City coordinates (example)
    lat, lng = 40.7128, -74.0060
    
    try:
        response = requests.get(f"{BASE_URL}/analysis/gis/infrastructure", params={"lat": lat, "lng": lng})
        response.raise_for_status()
        data = response.json()
        print(f"✅ Infrastructure Data Fetched: {len(data)} items")
        if len(data) > 0:
            print(f"   Sample Item: {data[0]['type']} - {data[0].get('label', 'No Label')}")
    except Exception as e:
        print(f"❌ Infrastructure Test Failed: {e}")

def test_cultural_endpoint():
    print(f"Testing Cultural Pulse Endpoint...")
    # New York City coordinates (example)
    lat, lng = 40.7128, -74.0060
    
    try:
        response = requests.get(f"{BASE_URL}/analysis/gis/cultural", params={"lat": lat, "lng": lng})
        response.raise_for_status()
        data = response.json()
        print(f"✅ Cultural Pulse Data Fetched: {len(data.get('buckets', []))} buckets")
        if data.get('buckets'):
            print(f"   Sample Bucket: Score {data['buckets'][0].get('value', 0)} - {data['buckets'][0].get('label')}")
    except Exception as e:
        print(f"❌ Cultural Pulse Test Failed: {e}")

if __name__ == "__main__":
    test_infra_endpoint()
    test_cultural_endpoint()
