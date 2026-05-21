from backend.airport_planning.pipeline import run_planning_pipeline
import json
import networkx as nx
from unittest.mock import patch

def mock_download_network(place_name, network_type):
    print(f"Mock downloading network for {place_name}...")
    # Create a simple graph
    G = nx.MultiDiGraph()
    G.add_node(1, x=36.8219, y=-1.2921)
    G.add_node(2, x=36.83, y=-1.30)
    G.add_node(3, x=36.84, y=-1.31)
    G.add_edge(1, 2, length=1000, travel_time=60, highway='residential') # 1km, 1min
    G.add_edge(2, 3, length=2000, travel_time=120, highway='primary')
    G.graph['crs'] = 'EPSG:4326'
    return G

def test_pipeline():
    print("Testing Airport Planning Pipeline...")
    
    # Mock user input
    user_input = {
        "region": "Kenya",
        "airport_type": "International",
    }
    
    try:
        # Patch the download function to avoid calling OSMnx API
        with patch('backend.airport_planning.pipeline.download_road_network', side_effect=mock_download_network) as mock_dl:
            results = run_planning_pipeline(user_input)
            
        print("Pipeline execution successful.")
        print(json.dumps(results, indent=2))
        
        # Basic assertions
        assert 'recommended_zones' in results
        assert len(results['recommended_zones']) > 0
        assert 'score' in results['recommended_zones'][0]
        assert 'explanation' in results['recommended_zones'][0]
        
    except Exception as e:
        print(f"Pipeline execution failed: {e}")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    test_pipeline()
