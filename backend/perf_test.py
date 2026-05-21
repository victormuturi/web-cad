
import sys
import os
import time

# Add parent dir to path
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from backend.urban_analysis_service import urban_analysis_service

def test_fetch():
    print("Starting test fetch for Nairobi CBD (Dense)...")
    start = time.time()
    # Nairobi Coords
    ctx = urban_analysis_service.analyze_urban_context(-1.286354, 36.823885, radius_km=1.0)
    print(f"Total time: {time.time() - start:.2f}s")

if __name__ == "__main__":
    test_fetch()
