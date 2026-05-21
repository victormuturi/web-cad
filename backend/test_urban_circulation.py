
from .urban_analysis_service import urban_analysis_service
import unittest

class TestUrbanCirculation(unittest.TestCase):
    def test_road_adjacency(self):
        # Mock site points
        site_points = [
            {"lat": -1.2910, "lng": 36.8210},
            {"lat": -1.2915, "lng": 36.8210},
            {"lat": -1.2915, "lng": 36.8215},
            {"lat": -1.2910, "lng": 36.8215}
        ]
        
        # Mock roads
        roads = [
            {
                "id": "primary-road",
                "name": "Main Highway",
                "category": "Arterial",
                "estimated_capacity": 2500,
                "points": [{"lat": -1.2912, "lng": 36.8205}, {"lat": -1.2912, "lng": 36.8220}]
            },
            {
                "id": "service-road",
                "name": "Minor Alley",
                "category": "Service",
                "estimated_capacity": 100,
                "points": [{"lat": -1.2916, "lng": 36.8212}, {"lat": -1.2918, "lng": 36.8212}]
            }
        ]
        
        analysis = urban_analysis_service._analyze_road_adjacency(roads, -1.2912, 36.8212, site_points)
        
        print("\n--- Adjacency Analysis Result ---")
        print(f"Primary Frontage: {analysis['primary_frontage']['name'] if analysis['primary_frontage'] else 'None'}")
        print(f"Service Frontage: {analysis['service_frontage']['name'] if analysis['service_frontage'] else 'None'}")
        for ap in analysis['access_points']:
            print(f"Access Point: {ap['type']} via {ap['road_id']}")
            
        self.assertIsNotNone(analysis['primary_frontage'])
        self.assertIsNotNone(analysis['service_frontage'])
        self.assertTrue(any(ap['type'] == 'main_entry' for ap in analysis['access_points']))
        self.assertTrue(any(ap['type'] == 'loading_dock' for ap in analysis['access_points']))

if __name__ == "__main__":
    unittest.main()
