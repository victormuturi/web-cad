import osmnx as ox
import geopandas as gpd
from shapely.geometry import Point, Polygon
import os
import math
import pandas as pd
from functools import lru_cache

# Optimization: Enable OSMnx Cache
ox.settings.use_cache = True
ox.settings.overpass_rate_limit_wait = True 
ox.settings.overpass_endpoint = 'https://overpass.kumi.systems/api/interpreter'
ox.settings.timeout = 180 # Increase timeout for large city queries
# ox.settings.log_console = False # Reduce I/O overhead

def download_road_network(place_name="Kenya", network_type="drive"):
    """
    Downloads the road network for a given place using OSMnx.
    Returns a NetworkX MultiDiGraph.
    """
    if os.environ.get("CAD_TEST_MODE") == "true":
        print(f"CAD_TEST_MODE active: Using mock network for {place_name}...")
        import networkx as nx
        G = nx.MultiDiGraph()
        G.add_node(1, x=36.8219, y=-1.2921)
        G.add_node(2, x=36.83, y=-1.30)
        G.add_node(3, x=36.84, y=-1.31)
        G.add_edge(1, 2, length=1000, travel_time=60, highway='residential')
        G.add_edge(2, 3, length=2000, travel_time=120, highway='primary')
        G.graph['crs'] = 'EPSG:4326'
        return G

    print(f"Downloading road network for {place_name}...")
    try:
        G = ox.graph_from_place(place_name, network_type=network_type, simplify=True)
        return G
    except Exception as e:
        print(f"Error downloading road network: {e}")
        return None

def fetch_features(point, tags, dist):
    """
    Robust wrapper for fetching features/geometries from OSMnx across versions (1.x, 2.x).
    """
    # OSMnx 2.0.0+ uses ox.features.from_point
    if hasattr(ox, 'features') and hasattr(ox.features, 'from_point'):
        try:
             return ox.features.from_point(point, tags, dist=dist)
        except Exception:
             pass 
    
    # OSMnx 1.x uses ox.features_from_point
    if hasattr(ox, 'features_from_point'):
        return ox.features_from_point(point, tags, dist=dist)
        
    # Legacy OSMnx uses ox.geometries_from_point
    if hasattr(ox, 'geometries_from_point'):
         return ox.geometries_from_point(point, tags, dist=dist)
         
    raise AttributeError("Could not find suitable function to fetch features in osmnx")

@lru_cache(maxsize=32)
def get_building_footprints(lat, lng, dist_meter=500):
    """
    Fetches building footprints within a distance of a point.
    Returns calculated density metrics.
    """
    # Precision reduction for cache hit optimization
    lat = round(lat, 4)
    lng = round(lng, 4)

    if os.environ.get("CAD_TEST_MODE") == "true":
        print(f"CAD_TEST_MODE active: Using mock building footprints...")
        return {
            "gsi": 0.45,
            "avg_footprint_area": 120.0,
            "total_footprints": 50,
            "grain": "fine",
            "footprints": [
                {
                    "id": "mock_1",
                    "name": "Mock Tower",
                    "levels": 10,
                    "height": 30,
                    "type": "apartments",
                    "points": [{"lat": lat + 0.0001, "lng": lng}, {"lat": lat + 0.0001, "lng": lng + 0.0001}, {"lat": lat, "lng": lng + 0.0001}, {"lat": lat, "lng": lng}]
                }
            ]
        }

    print(f"Fetching building footprints around {lat}, {lng} (radius {dist_meter}m)...")
    try:
        tags = {'building': True}
        gdf = fetch_features((lat, lng), tags, dist_meter)
        
        if gdf.empty:
            return {
                "gsi": 0.0,
                "avg_footprint_area": 0.0,
                "total_footprints": 0,
                "grain": "coarse"
            }
            
        # Calculate Metrics
        # GSI (Ground Space Index) = Total Building Area / Total Site Area
        # Site Area is approx circle area
        site_area = math.pi * (dist_meter ** 2)
        
        # Project to projected CRS for area calculation
        # Use a localized projection or UTM automatically
        gdf_proj = gdf.to_crs(gdf.estimate_utm_crs())
        total_building_area = gdf_proj.area.sum()
        
        gsi = total_building_area / site_area
        footprint_count = len(gdf)
        avg_area = total_building_area / footprint_count if footprint_count > 0 else 0
        
        # Infer "Grain"
        grain = "coarse"
        if footprint_count > 20 and avg_area < 200:
            grain = "fine"
        elif footprint_count > 10:
            grain = "medium"

        # Convert to WGS84 for visualization
        gdf_wgs = gdf.to_crs(epsg=4326)
        footprints_list = []
        
        # Helper to extract first valid value from a list of keys
        def get_valid(row, keys):
            for k in keys:
                val = row.get(k)
                if not pd.isna(val) and val != '':
                    return val
            return None

        for idx, row in gdf_wgs.iterrows():
            # Collect multilingual names
            names_i18n = {}
            for lang in ['en', 'ja', 'zh', 'ko', 'ar', 'es', 'fr']:
                val = row.get(f'name:{lang}', None)
                if val is not None and not pd.isna(val):
                    names_i18n[lang] = str(val)

            footprint_data = {
                "id": str(idx),
                "name": row.get('name', None),
                "names": names_i18n,  # multilingual names
                "levels": row.get('building:levels', None),
                "height": row.get('height', None),
                "type": row.get('building', 'yes'),
                "roof_shape": row.get('roof:shape', None),
                "material": row.get('building:material', row.get('material', None)),
                "roof_material": row.get('roof:material', None),
                "historic": row.get('historic', None),
                "year_built": get_valid(row, ['start_date', 'year_built', 'historic:start_date']),
                "use": row.get('building:use', row.get('amenity', None)),
                "shop": row.get('shop', None),
                "office": row.get('office', None),
                "amenity": row.get('amenity', None),
                "leisure": row.get('leisure', None),
                "tourism": row.get('tourism', None),
                "religion": row.get('religion', None),
                "points": []
            }
            
            # Clean up None/nan values
            if pd.isna(footprint_data['name']): footprint_data['name'] = None
            if pd.isna(footprint_data['levels']): footprint_data['levels'] = None
            if pd.isna(footprint_data['height']): footprint_data['height'] = None
            if pd.isna(footprint_data['type']): footprint_data['type'] = 'yes'
            if pd.isna(footprint_data['roof_shape']): footprint_data['roof_shape'] = None
            if pd.isna(footprint_data['material']): footprint_data['material'] = None
            if pd.isna(footprint_data['roof_material']): footprint_data['roof_material'] = None
            if pd.isna(footprint_data['historic']): footprint_data['historic'] = None
            if pd.isna(footprint_data['use']): footprint_data['use'] = None
            
            if row.geometry.geom_type == 'Polygon':
                footprint_data['points'] = [{"lat": y, "lng": x} for x, y in row.geometry.exterior.coords]
                footprints_list.append(footprint_data)
            elif row.geometry.geom_type == 'MultiPolygon':
                # Simpler: just flatten to multiple visual polygons sharing same meta
                for i, poly in enumerate(row.geometry.geoms):
                    fp = footprint_data.copy()
                    fp['id'] = f"{idx}_{i}"
                    fp['points'] = [{"lat": y, "lng": x} for x, y in poly.exterior.coords]
                    footprints_list.append(fp)

        return {
            "gsi": round(gsi, 3),
            "avg_footprint_area": round(avg_area, 1),
            "total_footprints": footprint_count,
            "grain": grain,
            "footprints": footprints_list
        }
        
    except Exception as e:
        print(f"Error fetching footprints: {e}")
        return {
            "gsi": 0.0,
            "avg_footprint_area": 0.0,
            "total_footprints": 0,
            "grain": "unknown",
            "footprints": []
        }

@lru_cache(maxsize=32)
def download_network_from_point(lat, lng, dist_meter=5000, network_type="drive", custom_filter=None):
    """
    Downloads the road network within a distance of a point.
    """
    # Precision reduction for cache hit optimization (4 decimals ~ 11m)
    lat = round(lat, 4)
    lng = round(lng, 4)

    if os.environ.get("CAD_TEST_MODE") == "true":
        print(f"CAD_TEST_MODE active: Using mock {network_type} network...")
        import networkx as nx
        G = nx.MultiDiGraph()
        # Create a small mock grid
        # Center node
        G.add_node(0, x=lng, y=lat) 
        # Add some neighbors
        for i in range(1, 10):
            offset = 0.005 * i
            G.add_node(i, x=lng + offset, y=lat + offset)
            # Speed/Time depends on mode
            speed = 50 if network_type == 'drive' else 5 # km/h
            length_m = 500 * i
            time_s = (length_m / 1000) / speed * 3600
            
            G.add_edge(0, i, length=length_m, travel_time=time_s, highway='primary')
            G.add_edge(i, 0, length=length_m, travel_time=time_s, highway='primary')
            
        G.graph['crs'] = 'EPSG:4326'
        return G

    print(f"Downloading {network_type} network around {lat}, {lng} (radius {dist_meter}m)...")
    try:
        if custom_filter:
             G = ox.graph_from_point((lat, lng), dist=dist_meter, custom_filter=custom_filter, simplify=True, retain_all=True)
        elif network_type == 'rail':
             cf = '["railway"~"rail|tram|subway|monorail|light_rail"]'
             G = ox.graph_from_point((lat, lng), dist=dist_meter, custom_filter=cf, simplify=True, retain_all=True)
        elif network_type == 'water':
             cf = '["waterway"]'
             G = ox.graph_from_point((lat, lng), dist=dist_meter, custom_filter=cf, simplify=True, retain_all=True)
        else:
             G = ox.graph_from_point((lat, lng), dist=dist_meter, network_type=network_type, simplify=True)
        return G
    except Exception as e:
        print(f"Error downloading network: {e}")
        return None

def load_local_gis_layer(filepath):
    """
    Loads a GIS layer (Shapefile, GeoJSON, etc.) using GeoPandas.
    """
    if not os.path.exists(filepath):
        print(f"File not found: {filepath}")
        return None
    
    try:
        gdf = gpd.read_file(filepath)
        return gdf
    except Exception as e:
        print(f"Error loading GIS layer: {e}")
        return None

from functools import lru_cache

@lru_cache(maxsize=32)
def _fetch_all_admin_boundaries(lat, lng):
    """
    Helper: Fetches administrative boundaries containing a point using Overpass 'is_in'.
    This is much more robust for large country/state polygons that might not have nodes near the point.
    """
    print(f"Fetching ALL admin boundaries containing {lat}, {lng}...")
    try:
        import requests
        overpass_url = ox.settings.overpass_endpoint
        
        # Combined query to get geometry directly for containing administrative relations
        query = f"""
        [out:json][timeout:30];
        is_in({lat},{lng})->.a;
        rel(pivot.a)["boundary"="administrative"]->.r;
        .r out geom;
        """
        
        response = requests.get(overpass_url, params={'data': query}, timeout=35)
        if response.status_code == 200:
            data = response.json()
            elements = data.get('elements', [])
            if elements:
                print(f"Found {len(elements)} administrative relations via Overpass.")
                return elements
            else:
                print("Overpass is_in returned no administrative relations.")
        else:
            print(f"Overpass query failed with status {response.status_code}")

        # Fallback to OSMnx dist-based if Overpass fails or returns nothing
        print("Falling back to OSMnx dist-based fetch.")
        tags = {'boundary': 'administrative'}
        dist = 10000 # 10km radius for fallback to catch most things
        gdf = fetch_features((lat, lng), tags, dist)
        return gdf
    except Exception as e:
        print(f"Error fetching all admin boundaries: {e}")
        return None

def get_political_boundaries(lat, lng, level=4):
    """
    Fetches administrative boundaries from OSM for a point.
    level 2 = Country, 4 = State/Province, 6 = County/District/City
    """
    print(f"Get boundaries for {lat}, {lng} at level {level}...")
    
    raw_data = _fetch_all_admin_boundaries(lat, lng)
    
    if raw_data is None:
        return []

    boundaries = []
    
    # 1. Handle Overpass elements (List of dicts)
    if isinstance(raw_data, list):
        for el in raw_data:
            tags = el.get('tags', {})
            el_level = tags.get('admin_level')
            if el_level == str(level):
                # Process Overpass geometry for relations
                # 'out geom' on relations returns a 'members' list where each member has 'geometry'
                # and sometimes a top-level 'bounds'.
                # For simplicity, we'll collect all outer ways to form the boundary.
                
                poly_points = []
                
                # If Overpass returned members (typical for relations)
                if 'members' in el:
                    # Collect all outer segments
                    outer_ways = [m for m in el['members'] if m.get('role') == 'outer' and 'geometry' in m]
                    # If no 'role' specified (legacy or simple relations), take all with geometry
                    if not outer_ways:
                        outer_ways = [m for m in el['members'] if 'geometry' in m]
                    
                    for way in outer_ways:
                        poly_points.append([{"lat": p['lat'], "lng": p['lon']} for p in way['geometry']])
                
                # If Overpass returned a single geometry (rare for relations but possible)
                elif 'geometry' in el:
                    poly_points.append([{"lat": p['lat'], "lng": p['lon']} for p in el['geometry']])
                
                if any(poly_points):
                    boundaries.append({
                        "id": str(el.get('id')),
                        "name": tags.get('name', 'Unknown'),
                        "level": level,
                        "points": poly_points
                    })
        
        if boundaries:
            return boundaries

    # 2. Handle GeoDataFrame from OSMnx (Fallback)
    if isinstance(raw_data, gpd.GeoDataFrame) and not raw_data.empty:
        try:
            if 'admin_level' not in raw_data.columns:
                return []
                
            filtered_gdf = raw_data[raw_data['admin_level'] == str(level)]
            point = Point(lng, lat)
            final_gdf = filtered_gdf[filtered_gdf.geometry.contains(point)]
            
            if 'name' in final_gdf.columns:
                final_gdf = final_gdf.drop_duplicates(subset=['name'])

            for idx, row in final_gdf.iterrows():
                if row.geometry.geom_type in ['Polygon', 'MultiPolygon']:
                    geom = row.geometry.simplify(0.001)
                    
                    def clean_coords(coords):
                        cleaned = []
                        for lng_val, lat_val in coords:
                            if not math.isnan(lat_val) and not math.isnan(lng_val):
                                cleaned.append({"lat": lat_val, "lng": lng_val})
                        return cleaned

                    p_points = []
                    if geom.geom_type == 'Polygon':
                        p_points = [clean_coords(geom.exterior.coords)]
                    elif geom.geom_type == 'MultiPolygon':
                        for p in geom.geoms:
                            p_points.append(clean_coords(p.exterior.coords))
                    
                    if any(p_points):
                        boundaries.append({
                            "id": str(idx[1]) if isinstance(idx, tuple) else str(idx),
                            "name": row.get('name', 'Unknown'),
                            "level": level,
                            "points": p_points
                        })
            return boundaries
        except Exception as e:
            print(f"Error filtering GDF boundaries: {e}")
            return []
            
    return []

@lru_cache(maxsize=32)
def get_nearby_poi(lat, lng, radius_km=1):
    """
    Fetches Points of Interest (POIs) around a location.
    """
    print(f"Fetching POIs around {lat}, {lng} radius {radius_km}km...")
    try:
        # Define tags for POIs we care about
        tags = {
            'amenity': ['school', 'hospital', 'restaurant', 'cafe', 'fast_food', 'bar', 'pub', 'bank', 'clinic', 'pharmacy', 'cinema', 'place_of_worship', 'kindergarten', 'university', 'library', 'fuel', 'parking', 'townhall', 'courthouse'],
            'shop': True,
            'office': True,
            'railway': ['station', 'subway_entrance', 'tram_stop'],
            'public_transport': ['station', 'stop_position'],
            'tourism': ['hotel', 'attraction', 'museum', 'gallery'],
            'leisure': ['park', 'garden', 'stadium', 'playground', 'sports_centre']
        }
        
        dist_m = radius_km * 1000
        
        gdf = fetch_features((lat, lng), tags, dist_m)
             
        if gdf.empty:
            return []

        pois = []
        for idx, row in gdf.iterrows():
            # Get geometry centroid for point-based representation
            centroid = row.geometry.centroid if hasattr(row.geometry, 'centroid') else row.geometry
            
            # Simple quadrant calculation relative to center
            d_lat = centroid.y - lat
            d_lng = centroid.x - lng
            
            quadrant = "North" if d_lat > 0 else "South"
            if abs(d_lng) > abs(d_lat):
                quadrant = "East" if d_lng > 0 else "West"
            
            # Extract type with priority
            poi_type = None
            
            # 1. Government (Specific Office or Amenity)
            if row.get('office') == 'government' or row.get('amenity') in ['townhall', 'courthouse']:
                poi_type = 'government'
            
            # 2. Office (Business)
            elif row.get('office') and not pd.isna(row.get('office')):
                poi_type = 'office'

            # 3. Standard Categories
            if not poi_type:
                poi_type = (row.get('amenity') or 
                           row.get('shop') or 
                           row.get('tourism') or
                           row.get('leisure') or
                           row.get('railway') or 
                           row.get('public_transport') or 
                           row.get('building'))
            
            # Cleanup: If the type is just "yes" (common in OSM), try to give it a better name or fallback
            if poi_type == 'yes':
                if not pd.isna(row.get('shop')): poi_type = 'shop'
                elif not pd.isna(row.get('office')): poi_type = 'office'
                elif not pd.isna(row.get('tourism')): poi_type = 'tourism'
                else: poi_type = 'other'

            if pd.isna(poi_type): poi_type = 'other'

            # Clean name for JSON safety if it's NaN
            p_name = row.get('name', 'Unknown')
            if pd.isna(p_name): p_name = 'Unknown'

            # Extract multilingual names
            names_i18n = {"original": p_name}
            for lang in ['en', 'ja', 'zh', 'ko', 'ar', 'es', 'fr']:
                val = row.get(f'name:{lang}', None)
                if val is not None and not pd.isna(val):
                    names_i18n[lang] = str(val)

            pois.append({
                "id": str(idx[1]) if isinstance(idx, tuple) else str(idx),
                "name": p_name,
                "names": names_i18n,
                "type": poi_type,
                "coords": {"lat": float(centroid.y), "lng": float(centroid.x)},
                "quadrant": quadrant
            })
            
        return pois
    except Exception as e:
        print(f"Error fetching POIs: {e}")
        return []

def get_elevation_grid(lat_min, lng_min, lat_max, lng_max, resolution=15):
    """
    Fetches elevation data for a grid of points within the specified bounding box.
    Uses the Open-Elevation API (public).
    """
    import numpy as np
    import requests
    import time

    print(f"Fetching elevation grid: [{lat_min}, {lng_min}] to [{lat_max}, {lng_max}] Res: {resolution}")

    # Generate grid points
    lats = np.linspace(lat_min, lat_max, resolution)
    lngs = np.linspace(lng_min, lng_max, resolution)
    
    locations = []
    for lat in lats:
        for lng in lngs:
            locations.append({"latitude": float(lat), "longitude": float(lng)})

    # Open-Elevation API endpoint
    # Note: Using a public instance. In production, a local instance or robust API is preferred.
    url = "https://api.open-elevation.com/api/v1/lookup"
    
    try:
        # Batch request
        response = requests.post(url, json={"locations": locations}, timeout=10)
        response.raise_for_status()
        data = response.json()
        
        results = data.get("results", [])
        # Reconstruct into a 2D grid (resolution x resolution)
        grid = []
        for i in range(resolution):
            row = []
            for j in range(resolution):
                row.append(results[i * resolution + j]["elevation"])
            grid.append(row)
            
        return grid
    except Exception as e:
        print(f"Elevation API Error: {e}")
        # Return a mock flat/dummy grid if API fails to avoid breaking UI
        return [[0.0 for _ in range(resolution)] for _ in range(resolution)]

def get_candidates_in_area(lat, lng, radius_km=5, level=10):
    """
    Fetches potential candidate zones within a radius.
    Tries to find administrative boundaries at the given level.
    If none found, returns a grid of points.
    """
    print(f"Searching for candidates around {lat}, {lng} radius {radius_km}km...")
    
    if os.environ.get("CAD_TEST_MODE") == "true":
        print("CAD_TEST_MODE active: Generating mock administrative candidates...")
        # Mock candidates around the center
        import random
        candidates = []
        for i in range(5):
            lat_offset = (random.random() - 0.5) * 0.02
            lng_offset = (random.random() - 0.5) * 0.02
            candidates.append({
                "id": f"mock_cand_{i}",
                "name": f"Mock Zone {i+1}",
                "coords": (lat + lat_offset, lng + lng_offset),
                "nearest_town": "Mock Town",
                "distance_to_town_km": 2.5,
                "flatness_index": 0.8 + (random.random() * 0.2)
            })
        return candidates

    candidates = []
    
    # 1. Try fetching administrative boundaries (e.g. neighborhoods)
    try:
        tags = {'boundary': 'administrative', 'admin_level': str(level)}
        dist_m = radius_km * 1000
        
        gdf = fetch_features((lat, lng), tags, dist_m)
             
        if not gdf.empty:
            # Filter by admin_level if needed (OSMnx often exact, but good to be safe)
            if 'admin_level' in gdf.columns:
                gdf = gdf[gdf['admin_level'] == str(level)]
            
            # Use centroids of these polygons as candidates
            # Deduplicate by name
            if 'name' in gdf.columns:
                 gdf = gdf.drop_duplicates(subset=['name'])
            
            for idx, row in gdf.iterrows():
                if row.geometry:
                    centroid = row.geometry.centroid
                    candidates.append({
                        "id": str(idx[1]) if isinstance(idx, tuple) else str(idx),
                        "name": row.get('name', 'Unknown Zone'),
                        "coords": (centroid.y, centroid.x), # lat, lng
                        "nearest_town": row.get('name', 'Unknown'), # Placeholder
                        "distance_to_town_km": 0, # Placeholder
                        "flatness_index": 0.9 # Placeholder
                    })
    except Exception as e:
        print(f"Error fetching candidate boundaries: {e}")
        
    # 2. Fallback: Grid generation if few/no candidates found
    if len(candidates) < 3:
        print("Few boundaries found, generating grid candidates...")
        # efficient simple grid
        import numpy as np
        # 1 deg lat approx 111km
        lat_step = (radius_km / 111.0) * 0.5 # step size
        lng_step = (radius_km / (111.0 * np.cos(np.radians(lat)))) * 0.5
        
        for i in [-1, 0, 1]:
            for j in [-1, 0, 1]:
                if i == 0 and j == 0 and len(candidates) > 0: continue # skip center if we have something? actually keep it
                
                c_lat = lat + (i * lat_step)
                c_lng = lng + (j * lng_step)
                candidates.append({
                    "id": f"grid_{i}_{j}",
                    "name": f"Zone {i},{j}",
                    "coords": (c_lat, c_lng),
                    "nearest_town": "Unknown", 
                    "distance_to_town_km": radius_km * 0.5,
                    "flatness_index": 0.85
                })
                
    return candidates[:5] # Return top 5 candidates max check
@lru_cache(maxsize=32)
def get_transport_routes(lat, lng, radius_km=1):
    """
    Fetches transport route relations (bus, train, tram lines) passing through the area.
    """
    print(f"Fetching transport routes around {lat}, {lng} (radius {radius_km}km)...")
    try:
        # Fetch relations with type=route and route=*
        tags = {
            'route': ['bus', 'train', 'tram', 'light_rail', 'subway', 'bicycle']
        }
        
        dist_m = radius_km * 1000
        gdf = fetch_features((lat, lng), tags, dist_m)
        
        if gdf.empty:
            return {}
            
        routes = {
            "bus": 0,
            "rail": 0,
            "tram": 0,
            "bicycle": 0,
            "list": []
        }
        
        # Deduplicate routes by 'ref' or 'name'
        seen_routes = set()
        
        for idx, row in gdf.iterrows():
            r_type = row.get('route')
            ref = row.get('ref')
            name = row.get('name')
            
            identifier = ref if ref else name
            if not identifier: identifier = str(idx)
            
            # Key for deduplication
            unique_key = f"{r_type}_{identifier}"
            
            if unique_key not in seen_routes:
                seen_routes.add(unique_key)
                
                # Categorize
                if r_type in ['train', 'subway', 'light_rail']:
                    routes['rail'] += 1
                elif r_type in ['bus', 'minibus', 'share_taxi']:
                    routes['bus'] += 1
                elif r_type == 'tram':
                    routes['tram'] += 1
                elif r_type == 'bicycle':
                    routes['bicycle'] += 1
                    
                routes['list'].append({
                    "type": r_type,
                    "ref": ref,
                    "name": name
                })
                
        return routes

    except Exception as e:
        print(f"Error fetching routes: {e}")
        return {}

def get_urban_env_data(lat, lng, dist_meter=1000, polygon_coords=None):
    """
    Fetches landuse, natural, leisure, and surface tags to analyze environment.
    If polygon_coords is provided (list of {lat, lng}), filters features strictly within usage.
    """
    import osmnx as ox
    import pandas as pd
    from shapely.geometry import Point, Polygon
    
    print(f"Fetching environmental & active mobility data around {lat}, {lng} (radius {dist_meter}m)...")
    try:
        tags = {
            'landuse': True,
            'leisure': True,
            'natural': True,
            'surface': True,
            'amenity': ['park', 'marketplace', 'townhall', 'community_centre'],
            'highway': ['footway', 'cycleway', 'path', 'pedestrian', 'steps'] # Added active mobility
        }
        
        gdf = fetch_features((lat, lng), tags, dist_meter)

        if gdf.empty:
            return {"landuse": {}, "env_features": [], "permeability": 1.0, "walkability": 0}

        # Filter by Polygon if provided
        if polygon_coords:
            try:
                # Create Shapely Polygon (ensure closed)
                if polygon_coords[0] != polygon_coords[-1]:
                    polygon_coords.append(polygon_coords[0])
                
                # Note: polygon_coords are {lat, lng}, shapely wants (x, y) = (lng, lat)
                poly_geom = Polygon([(p['lng'], p['lat']) for p in polygon_coords])
                
                # Filter GDF
                gdf = gdf[gdf.geometry.intersects(poly_geom)]
                
                if gdf.empty:
                     return {"landuse": {}, "env_features": [], "permeability": 1.0, "walkability": 0}
            except Exception as e:
                print(f"Error filtering by polygon: {e}")


        # 1. Analyze Landuse Distribution
        landuse_stats = {}
        if 'landuse' in gdf.columns:
            landuse_counts = gdf['landuse'].value_counts()
            landuse_stats = landuse_counts.to_dict()

        # 2. Analyze Env Features (Parks, Plazas, etc.)
        env_features = []
        
        # 3. Analyze Walkability (Active Mobility Density)
        path_length_km = 0
        
        for idx, row in gdf.iterrows():
            feature_type = row.get('landuse', row.get('leisure', row.get('natural', row.get('highway', 'other'))))
            feature = {
                "id": str(idx),
                "type": feature_type,
                "name": row.get('name', None),
                "surface": row.get('surface', None)
            }
            if pd.isna(feature['name']): feature['name'] = None
            if pd.isna(feature['surface']): feature['surface'] = None
            
            # Separate Paths from Areas
            if feature_type in ['footway', 'cycleway', 'path', 'pedestrian', 'steps']:
                # Calculate length if LineString
                if row.geometry.geom_type == 'LineString':
                    # Rough deg to km estimate (avg lat)
                    path_length_km += row.geometry.length * 111 # Approx
                elif row.geometry.geom_type == 'MultiLineString':
                    path_length_km += row.geometry.length * 111
            
            elif feature_type in ['park', 'grass', 'forest', 'garden', 'pitch', 'playground', 'plaza', 'recreation_ground', 'nature_reserve', 'heath', 'scrub', 'wood', 'meadow']:
                # Extract Geometry
                if hasattr(row, 'geometry') and row.geometry:
                    # Simplify slightly to reduce payload size
                    geom = row.geometry.simplify(0.00005) # ~5m prec
                    
                    if geom.geom_type == 'Polygon':
                         feature['points'] = [{"lat": y, "lng": x} for x, y in geom.exterior.coords]
                         env_features.append(feature)
                    elif geom.geom_type == 'MultiPolygon':
                         for i, poly in enumerate(geom.geoms):
                             # Clone feature for each part or just add as separate entry
                             f_part = feature.copy()
                             f_part['id'] = f"{feature['id']}_{i}"
                             f_part['points'] = [{"lat": y, "lng": x} for x, y in poly.exterior.coords]
                             env_features.append(f_part)
                    else:
                        # Fallback for point-based features (e.g. nodes)
                        if hasattr(geom, 'centroid'):
                             feature['center'] = {"lat": geom.centroid.y, "lng": geom.centroid.x}
                        elif hasattr(geom, 'y'):
                             feature['center'] = {"lat": geom.y, "lng": geom.x}
                        env_features.append(feature)
                else:
                    env_features.append(feature)

        # 3. Permeability Factor (Rough Estimate)
        permeable_tags = ['grass', 'forest', 'garden', 'park', 'soil', 'earth', 'sand']
        impermeable_tags = ['asphalt', 'paving', 'concrete', 'paved', 'sett']
        
        total_p = 0
        total_imp = 0
        if 'surface' in gdf.columns:
            surfaces = gdf['surface'].value_counts()
            for s, count in surfaces.items():
                if any(tag in str(s).lower() for tag in permeable_tags): total_p += count
                elif any(tag in str(s).lower() for tag in impermeable_tags): total_imp += count
        
        permeability = total_p / (total_p + total_imp) if (total_p + total_imp) > 0 else 0.5

        return {
            "landuse": landuse_stats,
            "env_features": env_features[:50], # Limit for UI
            "permeability": round(permeability, 2),
            "walkability": round(path_length_km, 2) # Total km of paths in context
        }
    except Exception as e:
        print(f"Error fetching env data: {e}")
        return {"landuse": {}, "env_features": [], "permeability": 0.5, "walkability": 0}


@lru_cache(maxsize=32)
def get_public_transport_stops(lat, lng, radius_km=1):
    """
    Fetches public transport stops (bus, tram, stations) within radius.
    """
    print(f"Fetching public transport stops around {lat}, {lng} (radius {radius_km}km)...")
    try:
        tags = {
            'highway': 'bus_stop',
            'public_transport': ['station', 'stop_position', 'platform'],
            'railway': ['tram_stop', 'subway_entrance', 'station', 'halt'],
            'amenity': 'bus_station'
        }
        
        dist_m = radius_km * 1000
        gdf = fetch_features((lat, lng), tags, dist_m)
        
        if gdf.empty:
            return []
            
        stops = []
        for idx, row in gdf.iterrows():
            centroid = row.geometry.centroid if hasattr(row.geometry, 'centroid') else row.geometry
            
            # Determine type
            t_type = "bus_stop"
            if row.get('railway') in ['station', 'halt', 'subway_entrance']: t_type = "train_station"
            elif row.get('railway') == 'tram_stop': t_type = "tram_stop"
            elif row.get('public_transport') == 'station': t_type = "station"
            
            stops.append({
                "id": str(idx[1]) if isinstance(idx, tuple) else str(idx),
                "name": row.get('name', 'Unnamed Stop'),
                "type": t_type,
                "lat": float(centroid.y),
                "lng": float(centroid.x),
                "operator": row.get('operator', None)
            })
            
        return stops
    except Exception as e:
        print(f"Error fetching transit stops: {e}")
        return []
