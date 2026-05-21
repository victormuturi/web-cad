
import sys
import os
from pathlib import Path
import json

# Add backend to path
backend_path = Path("/Users/omi/Desktop/CAD/backend")
sys.path.append(str(backend_path))

try:
    from llm_service import llm_service
    from urban_analysis_service import urban_analysis_service
    
    # Test cases: Mix of English and non-English names
    poi_names = [
        "Shinjuku Gyoen National Garden",  # English
        "新宿御苑",                          # Japanese
        "Tour Eiffel",                    # French
        "Louvre Museum",                  # English
        "東京タワー",                       # Japanese
        "Brandenburger Tor"               # German
    ]
    
    print("Testing LLMService.translate_poi_names...")
    translations = llm_service.translate_poi_names(poi_names)
    print("Translations:")
    print(json.dumps(translations, indent=2, ensure_ascii=False))
    
    # Test integration in UrbanAnalysisService
    print("\nTesting UrbanAnalysisService._categorize_pois_smartly integration...")
    test_pois = [
        {"id": "1", "name": "新宿御苑", "type": "other", "quadrant": "North"},
        {"id": "2", "name": "Tour Eiffel", "type": "other", "quadrant": "South"},
        {"id": "3", "name": "Central Park", "type": "leisure", "quadrant": "East"}
    ]
    
    urban_analysis_service._categorize_pois_smartly(test_pois)
    
    print("Categorized and Translated POIs:")
    for poi in test_pois:
        print(f"ID: {poi['id']}, Name: {poi['name']}, Type: {poi['type']}")
    
except Exception as e:
    print(f"Error during testing: {e}")
    import traceback
    traceback.print_exc()
