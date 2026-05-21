"""
routers/analysis.py
===================
WebCAD — Analysis module runner endpoints.
Generic module runner + ground_floor_porosity streaming runner.
Extracted from main.py (Phase 1 decomposition).
"""

from fastapi import APIRouter, HTTPException, Body
from fastapi.responses import StreamingResponse
import asyncio
import json

router = APIRouter()

@router.get("/analysis/pois/search")
def search_pois(lat: float, lng: float, query: str, radius_km: float = 2.0):
    """Tailored POI search using backend OSMnx caching."""
    try:
        from airport_planning.data_ingestion import get_nearby_poi
        pois = get_nearby_poi(lat, lng, radius_km=radius_km)
        lower_q = query.lower()
        results = [p for p in pois
                   if p.get("name") and p["name"] != "Unknown"
                   and lower_q in p["name"].lower()]
        return {"status": "success", "results": results[:20]}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# Global cache for offline POIs and known chains
_offline_poi_cache = None
_known_chains_cache = set()
_known_websites_cache = {}

@router.get("/analysis/pois/area")
def get_pois_in_area(lat: float, lng: float, radius_km: float = 0.6):
    """Get all commercial and public POIs within a radius completely OFFLINE using boston_pois.geojson."""
    global _offline_poi_cache, _known_chains_cache, _known_websites_cache
    try:
        import os, json, math
        
        if _offline_poi_cache is None:
            db_path = os.path.join(os.path.dirname(__file__), "..", "data", "boston_pois.geojson")
            chains_path = os.path.join(os.path.dirname(__file__), "..", "data", "known_chains_boston.json")
            
            if not os.path.exists(db_path):
                raise HTTPException(status_code=404, detail="boston_pois.geojson offline db not found")
                
            with open(db_path, "r", encoding="utf-8") as f:
                _offline_poi_cache = json.load(f)
            print(f"[Offline POI] Loaded {_offline_poi_cache.get('features', []).__len__()} POIs into memory cache.")
            
            if os.path.exists(chains_path):
                with open(chains_path, "r", encoding="utf-8") as f:
                    _known_chains_cache = set(json.load(f))
                print(f"[Offline POI] Loaded {len(_known_chains_cache)} known chains into memory cache.")
            
            websites_path = os.path.join(os.path.dirname(__file__), "..", "data", "known_websites_boston.json")
            if os.path.exists(websites_path):
                with open(websites_path, "r", encoding="utf-8") as f:
                    _known_websites_cache = json.load(f)
                print(f"[Offline POI] Loaded {len(_known_websites_cache)} known websites into memory cache.")
            
        geojson = _offline_poi_cache
        
        # 1 degree of lat = ~111km
        lat_deg_per_km = 1 / 111.0
        lng_deg_per_km = 1 / (111.0 * math.cos(math.radians(lat)))
        
        # Bounding box filter first (fast)
        lat_min, lat_max = lat - (radius_km * lat_deg_per_km), lat + (radius_km * lat_deg_per_km)
        lng_min, lng_max = lng - (radius_km * lng_deg_per_km), lng + (radius_km * lng_deg_per_km)
        
        results = []
        for feat in geojson.get("features", []):
            geom = feat.get("geometry", {})
            geom_type = geom.get("type")
            coords = geom.get("coordinates")
            
            p_lng, p_lat = None, None
            if geom_type == "Point" and coords and len(coords) >= 2:
                p_lng, p_lat = coords[0], coords[1]
            elif geom_type == "Polygon" and coords and len(coords) > 0 and len(coords[0]) > 0:
                # Naive centroid of outer ring
                pts = coords[0]
                p_lng = sum(p[0] for p in pts) / len(pts)
                p_lat = sum(p[1] for p in pts) / len(pts)
            elif geom_type == "MultiPolygon" and coords and len(coords) > 0 and len(coords[0]) > 0 and len(coords[0][0]) > 0:
                pts = coords[0][0]
                p_lng = sum(p[0] for p in pts) / len(pts)
                p_lat = sum(p[1] for p in pts) / len(pts)

            if p_lng is not None and p_lat is not None:
                if lat_min <= p_lat <= lat_max and lng_min <= p_lng <= lng_max:
                    # Haversine distance
                    dlat = math.radians(p_lat - lat)
                    dlng = math.radians(p_lng - lng)
                    a = math.sin(dlat/2) * math.sin(dlat/2) + math.cos(math.radians(lat)) \
                        * math.cos(math.radians(p_lat)) * math.sin(dlng/2) * math.sin(dlng/2)
                    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1-a))
                    dist_km = 6371 * c
                    
                    if dist_km <= radius_km:
                        props = feat.get("properties", {})
                        name = props.get("name")
                        if name and name != "Unknown":
                            poi_type = (props.get("amenity") or props.get("shop") or 
                                        props.get("leisure") or props.get("tourism") or 
                                        props.get("office") or props.get("building") or "other")
                            
                            # Process Ownership Classification
                            ownership = "independent"
                            if name in _known_chains_cache:
                                ownership = "corporate"
                            elif props.get("brand:wikidata") or props.get("brand:wikipedia"):
                                ownership = "corporate"
                            website = props.get("website") or props.get("contact:website") or _known_websites_cache.get(name, "")
                            
                            results.append({
                                "id": props.get("id", ""),
                                "name": name,
                                "type": poi_type,
                                "ownership": ownership,
                                "website": website,
                                "coords": {"lat": p_lat, "lng": p_lng}
                            })
                                
        return {"status": "success", "results": results}
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
from pydantic import BaseModel
import requests
import time

class LiveMatchRequest(BaseModel):
    text: str
    lat: float = None
    lng: float = None

_live_match_cache = {}
CACHE_TTL = 300  # 5 minutes

def get_live_match_cached(text: str, lat: float = None, lng: float = None):
    text_clean = text.strip().lower()
    if not text_clean or len(text_clean) < 3:
        return {"confidence": 0, "matches": [], "location": None}
        
    lat_r = round(lat, 2) if lat is not None else None
    lng_r = round(lng, 2) if lng is not None else None
    cache_key = (text_clean, lat_r, lng_r)
    
    now = time.time()
    if cache_key in _live_match_cache:
        ts, cached_res = _live_match_cache[cache_key]
        if now - ts < CACHE_TTL:
            return cached_res
            
    try:
        url = "https://nominatim.openstreetmap.org/search"
        params = {
            "q": text,
            "format": "json",
            "limit": 15
        }
        if lat is not None and lng is not None:
            # 1.0 degree viewbox around user (roughly 111km)
            params["viewbox"] = f"{lng - 1.0},{lat + 1.0},{lng + 1.0},{lat - 1.0}"
            params["bounded"] = 0
            
        headers = {"User-Agent": "WebCAD-LiveMatch"}
        res = requests.get(url, params=params, headers=headers, timeout=5)
        res.raise_for_status()
        data = res.json()
        
        if lat is not None and lng is not None and data:
            def get_distance(item):
                try:
                    item_lat = float(item.get("lat", 0))
                    item_lon = float(item.get("lon", 0))
                    return (item_lat - lat) ** 2 + (item_lon - lng) ** 2
                except:
                    return float('inf')
            data_sorted = sorted(data, key=get_distance)
        else:
            data_sorted = data
            
        matches = [item["display_name"] for item in data_sorted]
        location = matches[0] if matches else None
        confidence = 0.9 if location else 0.0
        
        result = {
            "confidence": confidence,
            "matches": matches[:5],
            "location": location
        }
        _live_match_cache[cache_key] = (now, result)
        return result
    except Exception as e:
        print(f"Live geocoding error: {e}")
        return {"confidence": 0, "matches": [], "location": None}

@router.post("/analysis/queries/live-match")
def live_match(req: LiveMatchRequest):
    return get_live_match_cached(req.text, req.lat, req.lng)

