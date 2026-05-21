
import os
import sys

# Add current directory to path
sys.path.append(os.getcwd())

from backend.airport_planning.pipeline import run_planning_pipeline

def test_pipeline():
    # Force test mode to use mock graph
    # os.environ["CAD_TEST_MODE"] = "true" 
    # Let's try WITHOUT test mode to see if fetch works, but OSM might be slow or fail in this env if no internet/keys
    # But user wants REAL data now, so let's try real mode or rely on mocks if env prevents.
    # The user complained about placeholder data, so we should test the real path logic if possible, 
    # but for safety in this shell we might stick to mocking the OSM response if needed.
    # For now, let's run it and see.
    os.environ["CAD_TEST_MODE"] = "true" 
    
    print("Running pipeline test with location...")
    user_inputs = {
        "region": "Kenya",
        "airport_type": "International Airport",
        "center": {"lat": -1.2921, "lng": 36.8219}, # Nairobi
        "radius": 2
    }
    
    try:
        results = run_planning_pipeline(user_inputs)
        print("Pipeline finished.")
        candidates = results.get('recommended_zones', [])
        print(f"Found {len(candidates)} candidates.")
        
        for i, cand in enumerate(candidates):
            print(f"Candidate {i+1}:")
            print(f"  Name: {cand.get('name')}")
            print(f"  Score: {cand.get('score')}")
            print(f"  Explanation: {cand.get('explanation')}")
            
    except Exception as e:
        print(f"Pipeline failed: {e}")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    test_pipeline()
