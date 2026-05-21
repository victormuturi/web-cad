import os
import sys
import json
import base64

# Ensure backend root is in PYTHONPATH
sys.path.insert(0, os.path.abspath(os.path.dirname(__file__)))

from clipseg_service import clipseg_service

def manual_rerun(filename="test_image.jpg"):
    print(f"--- CLIPSeg Manual Utility ---")
    print(f"Targeting: {filename}")
    
    # 1. Clear cache to force a fresh model pass
    clipseg_service._cached_probs.clear()
    
    # 2. Process the image
    success = clipseg_service.process_image(filename)
    
    if not success:
        print("Error: Could not process image. Check if it exists in backend/data/storefront_images/")
        return

    # 3. Retrieve and Export
    result_path = os.path.join(clipseg_service.result_dir, f"{filename}.json")
    with open(result_path, "r") as f:
        data = json.load(f)
        
    # Standardize result extraction
    overlay_b64 = data["overlay_b64"].split(",")[1]
    overlay_data = base64.b64decode(overlay_b64)
    
    output_path = "manual_overlay_output.jpg"
    with open(output_path, "wb") as f:
        f.write(overlay_data)
        
    print(f"\n[SUCCESS]")
    print(f"Stats: {json.dumps(data['stats'], indent=2)}")
    
    print("\n[DOMINANT COLOR PALETTES]")
    colors_data = data.get('colors', {})
    for category, cdata in colors_data.items():
        print(f"  {category.upper()}:")
        for i, col in enumerate(cdata.get('dominant_colors', [])):
            print(f"    {i+1}. {col['hex']} (Weight: {col['weight']})")
            
    print(f"\nSigns: {data['signs']}")
    print(f"Result exported to: backend/{output_path}")



if __name__ == "__main__":
    # You can change the filename here if you upload a new image
    manual_rerun("test_image.jpg")
