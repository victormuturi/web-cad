import sys
import os
sys.path.append(os.path.join(os.getcwd(), 'backend'))

from h3_service import h3_service

def test_h3():
    lat, lng = -1.286389, 36.817223 # Nairobi
    cell = h3_service.get_cell(lat, lng)
    print(f"Cell ID: {cell}")
    
    neighbors = h3_service.get_neighbors(cell)
    print(f"Neighbors count: {len(neighbors)}")
    
    boundary = h3_service.get_cell_boundary(cell)
    print(f"Boundary vertices: {len(boundary)}")

    poly = [
        {"lat": -1.28, "lng": 36.81},
        {"lat": -1.29, "lng": 36.81},
        {"lat": -1.29, "lng": 36.82},
        {"lat": -1.28, "lng": 36.82}
    ]
    cells = h3_service.geojson_to_h3(poly)
    print(f"Polygon fill count: {len(cells)}")

if __name__ == "__main__":
    test_h3()
