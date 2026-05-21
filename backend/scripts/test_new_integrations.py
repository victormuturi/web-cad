import requests
import json

def test_census_income(lat, lng):
    print(f"\n--- Testing Census Income for {lat}, {lng} ---")
    # 1. Get FIPS from FCC API
    try:
        fcc_url = "https://geo.fcc.gov/api/census/block/find"
        params = {"latitude": lat, "longitude": lng, "showall": "true", "format": "json"}
        resp = requests.get(fcc_url, params=params)
        data = resp.json()
        county = data['County']['FIPS']
        state = data['State']['FIPS']
        tract = data['Block']['FIPS'][5:11]
        print(f"FIPS: State={state}, County={county[2:]}, Tract={tract}")
        
        # 2. Get Income from Census ACS 5-Year (2021)
        # Variable B19013_001E = Median Household Income
        census_url = "https://api.census.gov/data/2021/acs/acs5"
        params = {
            "get": "B19013_001E,NAME",
            "for": f"tract:{tract}",
            "in": f"state:{state} county:{county[2:]}"
        }
        c_resp = requests.get(census_url, params=params)
        print(f"Census Response: {c_resp.status_code} - {c_resp.text}")
    except Exception as e:
        print(f"Census Error: {e}")

def test_ev_stations(lat, lng):
    print(f"\n--- Testing EV Charging Stations for {lat}, {lng} ---")
    try:
        # Open Charge Map
        url = "https://api.openchargemap.io/v3/poi/"
        params = {
            "output": "json",
            "latitude": lat,
            "longitude": lng,
            "distance": 5, # km
            "distanceunit": "KM",
            "maxresults": 5,
            "compact": True,
            "verbose": False
        }
        headers = {"User-Agent": "WebCAD-Test/1.0"} 
        # Note: API Key usually required for reliability, but let's test public permissive
        resp = requests.get(url, params=params, headers=headers)
        print(f"OCM Response: {resp.status_code}")
        if resp.status_code == 200:
            data = resp.json()
            print(f"Found {len(data)} stations.")
            if len(data) > 0:
                print(f"First Station: {data[0].get('AddressInfo', {}).get('Title')}")
    except Exception as e:
        print(f"EV Error: {e}")

def test_surface_temp(lat, lng):
    print(f"\n--- Testing NASA POWER Surface Temp for {lat}, {lng} ---")
    try:
        # NASA POWER API
        # T2M = Temperature at 2 Meters
        # TS = Earth Skin Temperature (Surface Temp)
        url = "https://power.larc.nasa.gov/api/temporal/daily/point"
        params = {
            "parameters": "TS",
            "community": "SB",
            "longitude": lng,
            "latitude": lat,
            "start": "20230101",
            "end": "20230105",
            "format": "JSON"
        }
        resp = requests.get(url, params=params)
        print(f"NASA Response: {resp.status_code}")
        if resp.status_code == 200:
            data = resp.json()
            ts = data.get('properties', {}).get('parameter', {}).get('TS', {})
            print(f"TS Data Sample: {list(ts.values())[:3]}")
    except Exception as e:
        print(f"NASA Error: {e}")

if __name__ == "__main__":
    # Test with Times Square, NY
    lat, lng = 40.7580, -73.9855
    
    test_census_income(lat, lng)
    test_ev_stations(lat, lng)
    test_surface_temp(lat, lng)
