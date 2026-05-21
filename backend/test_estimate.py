
import asyncio
import sys
import os
import osmnx as ox

# Add the current directory to sys.path so we can import main
sys.path.append(os.getcwd())

async def run_test():
    try:
        from main import estimate_city_archive
        print("--- STARTING CITY ESTIMATE DEBUG ---")
        print("Target: Boston, MA")
        print("Density: 25 samples per tract")
        
        # Testing if graph_from_place is better
        print("[Debug] Testing graph_from_place('Boston, MA')...")
        try:
            G = ox.graph_from_place("Boston, MA", network_type='drive')
            print(f"SUCCESS: Found {len(G.edges())} edges via graph_from_place")
        except Exception as e:
            print(f"graph_from_place failed: {e}")

        result = await estimate_city_archive(city="Boston, MA", samples_per_tract=25)
        
        if "error" in result:
            print(f"FAILED with error: {result['error']}")
        else:
            print(f"SUCCESS!")
            print(f"Total Tracts Found: {result.get('total_tracts')}")
            print(f"Valid Tracts (with income): {result.get('valid_tracts_count')}")
            print(f"Preview Points Generated: {len(result.get('preview_points', {}).get('features', []))}")
            print(f"Estimated Total Images: {result.get('total_images_estimate')}")
            
    except Exception as e:
        print(f"CRITICAL ERROR in test script: {e}")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    asyncio.run(run_test())
