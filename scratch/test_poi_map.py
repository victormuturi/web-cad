import math
import sys
import os
sys.path.insert(0, os.path.abspath('backend'))
from modules.ground_floor_porosity.porosity_service import analyze_programmatic_permeability

res = analyze_programmatic_permeability(35.6227, 139.7441, 300)
print("Keys:", res.keys())
print("Total POIs:", res.get("signage_count"))
