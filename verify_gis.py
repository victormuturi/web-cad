import sys
import os
sys.path.append(os.path.join(os.getcwd(), 'backend'))

from gis_layer_service import gis_layer_service

def test_gis_layers():
    lat, lng = -1.286389, 36.817223 # Nairobi
    layers = gis_layer_service.get_gis_layers(lat, lng)
    
    print(f"Layers keys: {list(layers.keys())}")
    
    infra = layers.get('infrastructure', [])
    print(f"Infrastructure features: {len(infra)}")
    if infra:
        print(f"First infra: {infra[0]['type']} with {len(infra[0]['points'])} points")
        
    cultural = layers.get('cultural', {})
    buckets = cultural.get('buckets', [])
    print(f"Cultural buckets: {len(buckets)}")
    if buckets:
        print(f"First bucket diversity: {buckets[0].get('diversity')}, hotspot_score: {buckets[0].get('hotspot_score')}")

if __name__ == "__main__":
    test_gis_layers()
