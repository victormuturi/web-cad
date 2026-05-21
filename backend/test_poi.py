from airport_planning.data_ingestion import get_nearby_poi
try:
    print(get_nearby_poi(38.37533073693322, -161.94893301532807, radius_km=2.0))
except Exception as e:
    print("ERROR:", e)
