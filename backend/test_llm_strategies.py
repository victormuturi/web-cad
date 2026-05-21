
import sys
import os
from pathlib import Path

# Add backend to path
backend_path = Path("/Users/omi/Desktop/CAD/backend")
sys.path.append(str(backend_path))

try:
    from llm_service import llm_service
    
    site_data = {
        "lat": 35.6774,
        "lng": 139.6532,
        "wind_direction": 45,
        "roads": [{"estimated_capacity": 5000}],
        "program": {"counts": {"residential": 50, "commercial": 20}}
    }
    
    program_data = {
        "id": "mixed_high",
        "name": "Mixed-Use Residential",
        "category": "Mixed Use",
        "description": "High-density mixed use with retail on ground floor."
    }
    
    print("Testing Strategy Analysis...")
    result = llm_service.analyze_strategies(site_data, program_data)
    
    import json
    print(json.dumps(result, indent=2))
    
except Exception as e:
    print(f"Error: {e}")
