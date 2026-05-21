from socio_economic_service import socio_economic_service
import json

def test_income_map():
    print("Testing Income Map (Block Groups)...")
    # Coordinates for a location with known data (e.g., Boston/Cambridge)
    # 42.3601, -71.0589 (Boston)
    lat, lng = 42.3501, -71.0689
    
    try:
        result = socio_economic_service.get_income_map(lat, lng)
        if "error" in result:
            print(f"❌ Error: {result['error']}")
        else:
            features = result.get('features', [])
            print(f"✅ Success! Fetched {len(features)} block groups.")
            if features:
                sample = features[0]
                print(f"   Sample GEOID: {sample['properties'].get('GEOID')}")
                print(f"   Income: ${sample['properties'].get('income')}")
                print(f"   Color: {sample['properties'].get('fill')}")
                
            # Verify we have block groups (GEOID length should be 12: 2 state + 3 county + 6 tract + 1 bg)
            # Actually TIGER GEOID for BG is 12 digits.
            # Tract is 11.
            if features and len(sample['properties'].get('GEOID', '')) == 12:
                 print("   ✅ GEOID length confirms Block Group level (12 digits).")
            elif features:
                 print(f"   ⚠️ GEOID length is {len(sample['properties'].get('GEOID', ''))} (Expected 12 for BG)")

    except Exception as e:
        print(f"❌ Exception: {e}")

if __name__ == "__main__":
    test_income_map()
