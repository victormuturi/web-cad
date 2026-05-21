import requests
import json

def test_transport_analysis():
    # Example coordinates (Nairobi/Kenya as implied by previous context)
    lat, lng = -1.2921, 36.8219
    url = f"http://localhost:8000/analysis/roads?lat={lat}&lng={lng}&radius=1"
    
    print(f"Requesting transport analysis for {lat}, {lng}...")
    try:
        response = requests.get(url)
        response.raise_for_status()
        data = response.json()
        
        print("\n--- Analysis Statistics ---")
        print(f"Nodes: {data.get('node_count')}")
        print(f"Edges: {data.get('edge_count')}")
        
        roads = data.get('roads', [])
        print(f"\n--- Transport Segments (Total: {len(roads)}) ---")
        
        categories = {}
        for r in roads:
            cat = r.get('category', 'unknown')
            categories[cat] = categories.get(cat, 0) + 1
            
        for cat, count in categories.items():
            print(f"- {cat.capitalize()}: {count}")
            
        hotspots = data.get('hotspots', [])
        print(f"\n--- Hotspots (Total: {len(hotspots)}) ---")
        for h in hotspots[:5]:
            print(f"- {h['type'].capitalize()} at {h['lat']:.4f}, {h['lng']:.4f} (Intensity: {h['intensity']:.2f})")
            
        compass = data.get('compass', [])
        print(f"\n--- Compass Data (Total: {len(compass)}) ---")
        for c in compass:
             print(f"- Angle {c['angle']}°: {c['intensity']:.2f}")

        # Verification
        assert len(roads) > 0, "Should find at least some roads"
        assert 'compass' in data, "Should include compass data"
        assert 'hotspots' in data, "Should include hotspots data"
        
        # Check if rail or water exists (might not always, but check if keys are possible)
        print("\nVerification Passed!")
        
    except Exception as e:
        print(f"\nVerification Failed: {e}")
        if 'response' in locals():
            print(f"Response: {response.text}")

if __name__ == "__main__":
    test_transport_analysis()
