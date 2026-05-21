
import json
import pytest
import sys
import os
sys.path.append(os.getcwd()) # Add CWD to path
try:
    from backend.weather_service import WeatherService
except ImportError:
    from weather_service import WeatherService

# Adjust import path if needed depending on where this is run
# or just use direct file loading

def test_japan_stations_exist():
    with open("backend/data/stations.json", "r") as f:
        stations = json.load(f)
    
    # Check for some expected Japanese cities
    japan_stations = [s for s in stations if s["country"] == "Japan"]
    print(f"Found {len(japan_stations)} Japanese stations")
    
    assert len(japan_stations) > 100, "Should have over 100 stations for Japan now"
    
    # Check specific ones
    cities = [s["city"] for s in japan_stations]
    assert "Tokyo" in cities or "Chiyoda" in cities or "Haneda" in [s.get("city") for s in japan_stations]
    assert "Sapporo" in cities
    assert "Naha" in cities or "Okinawa" in [s.get("province") for s in japan_stations]

def test_fetch_epw_japan():
    ws = WeatherService()
    # Coordinates for Tokyo (approx)
    lat, lon = 35.6895, 139.6917 
    
    station = ws.find_closest_station(lat, lon)
    print(f"Closest to Tokyo ({lat}, {lon}): {station['city']} ({station['id']})")
    
    assert station["country"] == "Japan"
    
    # Try fetching (mocked or real? Real is fine if we want to valid URL)
    # But let's just check the URL allows HEAD request at least, or just print it.
    # ws.fetch_epw might trigger download.
    # We can try it.
    
    try:
        epw_content = ws.fetch_epw(lat, lon)
        assert "EPW" in epw_content or "LOCATION" in epw_content
        print("Successfully fetched EPW data for Tokyo")
    except Exception as e:
        pytest.fail(f"Failed to fetch EPW: {e}")

if __name__ == "__main__":
    # simple runner
    test_japan_stations_exist()
    test_fetch_epw_japan()
