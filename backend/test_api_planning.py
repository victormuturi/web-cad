import pytest
from fastapi.testclient import TestClient
from backend.main import app
from unittest.mock import patch
import networkx as nx

client = TestClient(app)

def mock_download_network(place_name, network_type):
    # Create a simple graph for testing
    G = nx.MultiDiGraph()
    G.add_node(1, x=36.8219, y=-1.2921)
    G.add_node(2, x=36.83, y=-1.30)
    G.add_node(3, x=36.84, y=-1.31)
    G.add_edge(1, 2, length=1000, travel_time=60, highway='residential')
    G.add_edge(2, 3, length=2000, travel_time=120, highway='primary')
    G.graph['crs'] = 'EPSG:4326'
    return G

@patch('backend.airport_planning.pipeline.download_road_network', side_effect=mock_download_network)
def test_plan_airport_endpoint(mock_dl):
    """
    Test the /planning/airport POST endpoint.
    """
    response = client.post(
        "/planning/airport",
        json={"region": "Kenya", "airport_type": "International"}
    )
    
    assert response.status_code == 200
    data = response.json()
    
    assert "recommended_zones" in data
    assert len(data["recommended_zones"]) > 0
    assert data["status"] == "completed"
    
    # Check structure of a zone
    zone = data["recommended_zones"][0]
    expected_keys = ["id", "coords", "nearest_town", "distance_to_town_km", "score", "explanation"]
    for key in expected_keys:
        assert key in zone

def test_plan_airport_invalid_input():
    """
    Test error handling (if any specific ones are implemented).
    Currently the pipeline is quite robust but we can check if it fails gracefully.
    """
    # Patch where it is imported in main.py
    with patch('backend.main.run_planning_pipeline', side_effect=Exception("Simulated error")):
        response = client.post(
            "/planning/airport",
            json={"region": "Invalid", "airport_type": "None"}
        )
        assert response.status_code == 500
        assert "detail" in response.json()
