import sys
import os

# Add backend directory to sys.path
sys.path.append(os.path.join(os.getcwd(), 'backend'))

from airport_planning.data_ingestion import get_political_boundaries

def test_boundaries():
    # Nairobi coordinates
    lat = -1.2921
    lng = 36.8219
    
    print(f"Testing for Nairobi: {lat}, {lng}")
    
    levels = [2, 4, 6, 8, 10]
    for level in levels:
        print(f"\n--- Level {level} ---")
        boundaries = get_political_boundaries(lat, lng, level=level)
        print(f"Level {level} count: {len(boundaries)}")
        for b in boundaries:
            print(f" - {b['name']} ({b['id']})")

if __name__ == "__main__":
    test_boundaries()
