import requests
import json

def test_gis_boundaries():
    url = "http://localhost:8000/gis/boundaries"
    # Nairobi, Kenya
    params = {
        "lat": -1.2921,
        "lng": 36.8219,
        "level": 4 # State/Province level
    }
    
    print(f"Testing GIS endpoint: {url} with params {params}")
    try:
        response = requests.get(url, params=params)
        print(f"Status Code: {response.status_code}")
        if response.status_code == 200:
            data = response.json()
            print(f"Status: {data.get('status')}")
            boundaries = data.get('boundaries', [])
            print(f"Found {len(boundaries)} boundaries")
            for b in boundaries:
                print(f" - ID: {b.get('id')}, Name: {b.get('name')}, Level: {b.get('level')}")
                # print(f"   Points sample: {b.get('points')[0][0] if b.get('points') else 'N/A'}")
        else:
            print(f"Error: {response.text}")
    except Exception as e:
        print(f"Failed to connect: {e}")

if __name__ == "__main__":
    # Note: Backend must be running for this to work.
    test_gis_boundaries()
