from backend.obj_service import parse_obj
import json

obj_content = b"""
# Test OBJ File
g Layer1
v 0.0 0.0 0.0
v 1.0 0.0 0.0
v 1.0 1.0 0.0
v 0.0 1.0 0.0
f 1 2 3 4
"""

try:
    result = parse_obj(obj_content)
    print("Parsed Successfully!")
    print(json.dumps(result, indent=2))
    
    # Assertions
    assert "Layer1" in result["layers"]
    assert len(result["entities"]) == 1
    assert result["entities"][0]["type"] == "3DFACE"
    assert len(result["entities"][0]["points"]) == 4
    print("All checks passed.")
except Exception as e:
    print(f"FAILED: {e}")
