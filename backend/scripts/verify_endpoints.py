import requests
import time

BASE_URL = "http://localhost:8000"

def verify():
    print("Verifying New Endpoints...")
    lat, lng = 40.7580, -73.9855 # Times Square

    # 1. Income
    print("\n[1] Testing /analysis/demographics/income")
    try:
        resp = requests.get(f"{BASE_URL}/analysis/demographics/income", params={"lat": lat, "lng": lng})
        print(f"Status: {resp.status_code}")
        print(f"Body: {resp.json()}")
    except Exception as e:
        print(f"Income Failed: {e}")

    # 2. EV Stations
    print("\n[2] Testing /analysis/transport/ev-stations")
    try:
        resp = requests.get(f"{BASE_URL}/analysis/transport/ev-stations", params={"lat": lat, "lng": lng})
        print(f"Status: {resp.status_code}")
        # Print summary to avoid spam
        data = resp.json()
        if "stations" in data:
            print(f"Found {len(data['stations'])} stations.")
        else:
            print(f"Body: {data}")
    except Exception as e:
        print(f"EV Failed: {e}")

    # 3. Trends
    print("\n[3] Testing /analysis/market/trends")
    try:
        resp = requests.get(f"{BASE_URL}/analysis/market/trends", params={"keyword": "EV Charging"})
        print(f"Status: {resp.status_code}")
        data = resp.json()
        if "timeline" in data:
            print(f"Timeline points: {len(data['timeline'])}")
            print(f"Average: {data.get('average')}")
        else:
            print(f"Body: {data}")
    except Exception as e:
        print(f"Trends Failed: {e}")

    # 4. Surface Temp
    print("\n[4] Testing /analysis/environment/surface-temp")
    try:
        resp = requests.get(f"{BASE_URL}/analysis/environment/surface-temp", params={"lat": lat, "lng": lng})
        print(f"Status: {resp.status_code}")
        print(f"Body: {resp.json()}")
    except Exception as e:
        print(f"Temp Failed: {e}")

if __name__ == "__main__":
    verify()
