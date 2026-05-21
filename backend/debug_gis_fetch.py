import time
from backend.airport_planning.data_ingestion import get_political_boundaries
import os

# Disable test mode to hit real API
if "CAD_TEST_MODE" in os.environ:
    del os.environ["CAD_TEST_MODE"]

def test_boundaries(lat, lng):
    print(f"--- Testing Boundaries for {lat}, {lng} ---")
    levels = [4, 6, 8, 10]
    
    for level in levels:
        start = time.time()
        print(f"\nRequesting Level {level}...")
        try:
            res = get_political_boundaries(lat, lng, level)
            elapsed = time.time() - start
            print(f"Level {level}: Found {len(res)} boundaries in {elapsed:.2f}s")
            for b in res:
                print(f" - {b['name']} (ID: {b['id']})")
        except Exception as e:
            print(f"Level {level} Failed: {e}")

if __name__ == "__main__":
    # Nairobi Coords (from user context)
    test_boundaries(-1.2921, 36.8219)
