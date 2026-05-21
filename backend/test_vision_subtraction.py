import sys
from unittest.mock import MagicMock

# Mock cv2 before importing backend.vision_service
sys.modules["cv2"] = MagicMock()

import unittest
from backend.vision_service import VisionService

class TestVisionSubtraction(unittest.TestCase):
    def setUp(self):
        self.service = VisionService()

    def test_filter_existing_roads(self):
        # 1. Setup Mock Data
        
        # Existing OSM Road: Horizontal line at lat 0, lng 0 to 0.01
        osm_roads = [{
            "id": "osm-1",
            "points": [{"lat": 0.0, "lng": 0.0}, {"lat": 0.0, "lng": 0.01}]
        }]
        
        # Vision Road 1: Exactly over the OSM road (Should be REMOVED)
        vision_road_overlap = {
            "id": "cv-1",
            "points": [{"lat": 0.0, "lng": 0.0}, {"lat": 0.0, "lng": 0.01}]
        }
        
        # Vision Road 2: Far away (Should be KEPT)
        # 0.001 deg is approx 111m, well outside the 15m buffer
        vision_road_new = {
            "id": "cv-2",
            "points": [{"lat": 0.001, "lng": 0.0}, {"lat": 0.001, "lng": 0.01}]
        }
        
        # Vision Road 3: Touching/Crossing but mostly new? 
        # Let's test a crossing road. Intersection is small point. Should be KEPT.
        vision_road_cross = {
            "id": "cv-3",
            "points": [{"lat": -0.001, "lng": 0.005}, {"lat": 0.001, "lng": 0.005}]
        }

        vision_roads = [vision_road_overlap, vision_road_new, vision_road_cross]
        
        # 2. Run Filter
        filtered = self.service._filter_existing_roads(osm_roads, vision_roads)
        
        # 3. Assertions
        ids = [r['id'] for r in filtered]
        
        print(f"Filtered IDs: {ids}")
        
        self.assertNotIn("cv-1", ids, "Overlapping road should be removed")
        self.assertIn("cv-2", ids, "Far away road should be kept")
        self.assertIn("cv-3", ids, "Crossing road should be kept (small intersection)")

if __name__ == '__main__':
    unittest.main()
