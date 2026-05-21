import json, sys, os
sys.path.append("/Users/omi/Desktop/CAD/backend")
from analysis_modules.street_facade_analysis import StreetFacadeAnalysisModule
import asyncio

m = SamRetailStreetsModule()
m._gsv_key = m._get_gsv_key()
print("GSV KEY:", m._gsv_key[:10] if m._gsv_key else None)
print("FETCH:", len(m._fetch_gsv(35.6762, 139.6503, 90) or ""))
