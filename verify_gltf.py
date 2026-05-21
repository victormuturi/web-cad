import trimesh
import json
import numpy as np

# Create a sample GLB using Trimesh
mesh = trimesh.creation.box(extents=[1, 1, 1])
scene = trimesh.Scene(mesh)
glb_data = scene.export(file_type='glb')

from backend.gltf_service import parse_gltf

try:
    print("Parsing generated GLB...")
    result = parse_gltf(glb_data, 'glb')
    
    print("Layers:", result['layers'].keys())
    print("Entities Count:", len(result['entities']))
    if len(result['entities']) > 0:
        print("First Entity Type:", result['entities'][0]['type'])
    
    assert len(result['entities']) > 0
    assert result['metadata']['format'] == 'gltf'
    print("SUCCESS: GLB Parsed Correctly")
except Exception as e:
    print(f"FAILED: {e}")
