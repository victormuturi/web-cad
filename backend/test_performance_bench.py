import time
import pytest
from unittest.mock import patch, MagicMock
from backend.urban_analysis_service import UrbanAnalysisService

@pytest.fixture
def service():
    return UrbanAnalysisService()

def mock_slow_function(*args, **kwargs):
    time.sleep(1) # Simulate network delay
    return []

def mock_slow_dict_function(*args, **kwargs):
    time.sleep(1)
    return {"gsi": 0.5, "footprints": []}

def mock_slow_network(*args, **kwargs):
    time.sleep(1)
    mock_g = MagicMock()
    # Mock edges as a callable that returns an empty list
    mock_g.edges.return_value = []
    # Also support iteration on edges directly if code does that (though code calls it)
    mock_g.nodes = []
    return mock_g

def test_analyze_urban_context_concurrency(service):
    """
    Verifies that urban context analysis runs sub-tasks concurrently.
    We mock 4 sub-tasks, each takes 1s.
    Sequential: ~4s
    Parallel: ~1s (plus overhead)
    """
    with patch('backend.urban_analysis_service.get_nearby_poi', side_effect=mock_slow_function), \
         patch('backend.urban_analysis_service.download_network_from_point', side_effect=mock_slow_network), \
         patch('backend.urban_analysis_service.get_building_footprints', side_effect=mock_slow_dict_function), \
         patch('backend.urban_analysis_service.get_urban_env_data', side_effect=mock_slow_dict_function):
        
        start = time.time()
        result = service.analyze_urban_context(0, 0)
        end = time.time()
        
        duration = end - start
        print(f"Parallel Execution Duration: {duration:.2f}s")
        
        # It should be faster than 3 seconds (allowing some buffer above 1s)
        assert duration < 2.5 
        assert duration > 0.9 # Should be at least 1s

def test_analyze_roads_concurrency(service):
    """
    Verifies that road analysis fetches networks concurrently.
    3 networks * 1s each.
    Sequential: ~3s
    Parallel: ~1s
    """
    with patch('backend.urban_analysis_service.download_network_from_point', side_effect=mock_slow_network):
        start = time.time()
        result = service.analyze_roads(0, 0)
        end = time.time()
        
        duration = end - start
        print(f"Road Analysis Duration: {duration:.2f}s")
        
        assert duration < 2.0
        assert duration > 0.9
