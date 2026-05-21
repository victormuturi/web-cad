import time
import math
from typing import List, Dict, Any, Optional

class UrbanAnalysisService:
    def __init__(self):
        self.translation_cache = {} # {(h3_index, lang): {orig_name: trans_name}}
        self.h3_pois_cache = {}      # {h3_index: [pois]} for fast retrieval

    def get_buildings_only(self, lat, lng, radius_km=0.5):
        """
        Fast fetch for just building footprints.
        """
        try:
            from airport_planning.data_ingestion import get_building_footprints, get_nearby_poi
            # Use smaller radius and pure footprint fetch for speed
            # Match comprehensive fetch cap of 1000m
            limit_dist = min(radius_km * 1000, 1000)
            
            # Fetch footprints and a small set of POIs for classification context
            density_metrics = get_building_footprints(lat, lng, dist_meter=limit_dist)
            pois = get_nearby_poi(lat, lng, radius_km=min(radius_km, 0.3)) # Small radius for speed
            
            # Enrich with classification logic
            footprints = density_metrics.get('footprints', [])
            enriched = self._enhance_building_classification(footprints, pois)
            
            # Sanitize for JSON compliance (replace NaN with None)
            response = {
                "density": {k: v for k, v in density_metrics.items() if k != 'footprints'},
                "footprints": enriched
            }
            return UrbanAnalysisService.clean_nans(response)
        except Exception as e:
            print(f"Fast Building Fetch Error: {e}")
            return {"footprints": [], "density": {}}

    def get_places_only(self, lat, lng, radius_km=0.5):
        """
        Fast fetch for just POIs. Includes smart categorization.
        """
        try:
            from airport_planning.data_ingestion import get_nearby_poi
            # Limit radius to 1km max for speed
            limit_radius = min(radius_km, 1.0)
            pois = get_nearby_poi(lat, lng, limit_radius)
            
            # Apply smart categorization to maintain consistency with main analysis
            self._categorize_pois_smartly(pois)
            
            # Recalculate counts after categorization
            categories = {}
            for poi in pois:
                p_type = poi['type']
                categories[p_type] = categories.get(p_type, 0) + 1
                
            return UrbanAnalysisService.clean_nans({
                "pois": pois, 
                "count": len(pois),
                "counts": categories
            })
        except Exception as e:
            print(f"Fast POI Fetch Error: {e}")
            return {"pois": [], "count": 0, "counts": {}}

    def analyze_urban_context(self, lat, lng, radius_km=1, polygon_coords=None, scale='neighborhood', h3_index=None):
        """
        Analyzes the urban surroundings: POIs, road density, and building footprints.
        Returns a structured SiteContext, aware of scalar H3 positions.
        """
        from airport_planning.data_ingestion import get_nearby_poi, download_network_from_point, get_building_footprints, get_urban_env_data
        from h3_service import h3_service
        import concurrent.futures

        target_res = h3_service.get_res_from_scale(scale)
        
        print(f"\n[BACKEND H3] Scalar Context Request:")
        print(f"  - Scale: {scale.upper()}")
        print(f"  - Target Resolution: {target_res}")
        print(f"  - Priority H3 Index: {h3_index}")
        print(f"  - Center: ({lat}, {lng})\n")
        
        # If h3_index is provided but doesn't match target_res, re-center or validate
        # We use the provided lat/lng as the true center, but h3_index can be used for caching
        logs = []
        logs.append(f"Starting analysis for {lat:.4f}, {lng:.4f}")

        # DEBUG LOGGING
        with open("backend_debug.log", "a") as f:
            f.write(f"Analyzing context for {lat}, {lng}, r={radius_km}\n")
        
        start_time = time.time()
        
        # Optimize: Ensure we fetch enough road network for the transport layer too (usually 0.6km min)
        # Use 'drive' network type for speed instead of complex filter
        road_fetch_radius = max(radius_km, 0.6)

        # Parallel Execution
        with concurrent.futures.ThreadPoolExecutor(max_workers=5) as executor:
            # Schedule tasks
            # Fetch road network using standard 'drive' type for speed (OSMnx optimized)
            future_road_network = executor.submit(download_network_from_point, lat, lng, dist_meter=road_fetch_radius*1000, network_type="drive")
            
            # Limit radius for building fetch/env to 1000m for performance, as per user optimization request
            limit_dist = min(radius_km*1000, 1000)
            
            # Limit POI specific fetch to 500m as well (Amenities > 500m rarely affect massing)
            poi_fetch_radius = min(radius_km, 0.5)
            future_pois = executor.submit(get_nearby_poi, lat, lng, poi_fetch_radius)
            
            future_footprints = executor.submit(get_building_footprints, lat, lng, dist_meter=limit_dist)
            future_env = executor.submit(get_urban_env_data, lat, lng, dist_meter=limit_dist)
            
            # Wait for results
            t0 = time.time()
            pois = future_pois.result()
            logs.append(f"Fetched {len(pois)} Points of Interest in {time.time()-t0:.2f}s")
            
            t0 = time.time()
            road_network = future_road_network.result()
            logs.append(f"Loaded road network ({len(road_network.edges) if road_network else 0} edges)")
            
            t0 = time.time()
            density_metrics = future_footprints.result()
            foots = density_metrics.get('footprints', [])
            logs.append(f"Analyzed {len(foots)} building footprints")
            
            t0 = time.time()
            env_data = future_env.result()
            logs.append("Parsed environmental and landuse data")

        # 1. Smart POI Categorization
        categorized = self._categorize_pois_smartly(pois, logger=logs)
        if categorized:
            logs.append("Smart POI categorization complete")
        
        categories = {}
        quadrants = {"North": [], "South": [], "East": [], "West": []}
        
        for poi in pois:
            p_type = poi['type']
            categories[p_type] = categories.get(p_type, 0) + 1
            quadrants[poi['quadrant']].append(poi)

        # 2. INFER RESIDENTIAL FROM FOOTPRINTS
        # Generic POIs often miss actual homes. We check building tags.
        all_footprints = density_metrics.get('footprints', [])
        
        for fp in all_footprints:
            raw_type = fp.get('type')
            if raw_type is None or raw_type == '':
                b_type = 'yes'
            else:
                b_type = str(raw_type).lower()
            
            if b_type in ['apartments', 'residential', 'house', 'detached', 'semidetached_house', 'terrace', 'dormitory']:
                categories['residential'] = categories.get('residential', 0) + 1
            
        road_count = len(road_network.edges) if road_network else 0
        
        processed_roads = self._process_road_network(road_network, lat, lng)
        roads_for_typology = processed_roads.get('roads', [])
        
        # 3. Analyze Lot Typology and Enhance Classification
        footprints_raw = density_metrics.pop('footprints', [])
        
        # Enhance classification BEFORE typology for better context
        enhanced_footprints = self._enhance_building_classification(footprints_raw, pois)
        
        try:
            footprints = self.analyze_lot_typology(enhanced_footprints, roads_for_typology, hotspots=processed_roads.get('hotspots', []))
            logs.append(f"Classified {len(footprints)} lot typologies and refined usage types")
        except Exception as e:
            logs.append(f"Lot typology analysis failed: {e}")
            footprints = enhanced_footprints

        # 4. Apply H3 Translation Cache
        # If we have translations for this specific hex or its parent, apply them
        from h3_service import h3_service
        neighborhood_h3 = h3_service.get_cell(lat, lng, res=11)
        cache_key = (neighborhood_h3, 'en') # Default to English
        
        if cache_key in self.translation_cache:
            hex_translations = self.translation_cache[cache_key]
            logs.append(f"Applying {len(hex_translations)} cached translations for hex {neighborhood_h3}")
            for p in pois:
                name = p.get('name')
                if name in hex_translations:
                    if 'names' not in p: p['names'] = {}
                    p['names']['en'] = hex_translations[name]
                    # Also update main name if it's CJK/Local to ensure it's used in search/display
                    p['name'] = hex_translations[name]

        try:
            site_context = {
                "h3_index": h3_service.get_cell(lat, lng, res=target_res),
                "density": density_metrics,
                "footprints": footprints[:3000], # Correctly apply the increased limit here
                "env": env_data, # landuse, permeability, env_features
                "h3_buckets": h3_service.smooth_bucket_data([{"lat": p.get('coords', {}).get('lat', 0), "lng": p.get('coords', {}).get('lng', 0)} for p in pois if 'coords' in p], res=target_res, k=1, decay=0.6) if pois else [],
                "scale": scale,
                "resolution": target_res,
                "program": {
                    "counts": categories,
                    "total_pois": len(pois),
                    "dominant_usage": max(categories, key=categories.get) if categories else "unknown",
                    "vectors": {q: max([p['type'] for p in items], key=[p['type'] for p in items].count) if items else "none" for q, items in quadrants.items()}
                },
                "identity": {
                    "neighborhood_type": "Urban Core" if density_metrics['gsi'] > 0.5 else "Suburban" if density_metrics['gsi'] > 0.2 else "Rural",
                },
                "roads": processed_roads['roads'],
                "hotspots": processed_roads['hotspots'],
                "compass": processed_roads['compass'],
                "access_analysis": self._analyze_road_adjacency(processed_roads['roads'], lat, lng, polygon_coords),
                "pois": pois[:500],
                "poi_clusters": self._cluster_pois_by_interaction(pois),
                "counts": categories,
                "quadrant_distribution": {q: len(items) for q, items in quadrants.items()},
                "road_density": road_count,
                "total_pois": len(pois),
                "logs": logs # Return logs to frontend
            }
            return self.clean_nans(site_context)
        except Exception as e:
            print(f"[ERROR] analyze_urban_context failure: {e}")
            import traceback
            traceback.print_exc()
            return {"error": str(e), "logs": logs}

    @staticmethod
    def clean_nans(obj):
        import math
        import numpy as np
        import pandas as pd
        
        # 1. Handle containers (Recursion)
        if isinstance(obj, dict):
            return {UrbanAnalysisService.clean_nans(k): UrbanAnalysisService.clean_nans(v) for k, v in obj.items()}
        if isinstance(obj, (list, tuple)):
            return [UrbanAnalysisService.clean_nans(x) for x in obj]
        if isinstance(obj, (pd.Series, np.ndarray)):
            return [UrbanAnalysisService.clean_nans(x) for x in obj.tolist()]
        if isinstance(obj, pd.DataFrame):
            return obj.to_dict(orient='records') # Usually we want records for JSON
            
        # 2. Robust check for "NaN-ish" values using pandas
        # pd.isna handles: None, np.nan, float('nan'), pd.NA, pd.NaT
        if pd.isna(obj):
             return None
             
        # 3. Handle specific numeric types
        # Normalize numpy scalars to native python (json-serializable)
        if isinstance(obj, (np.integer, np.floating)):
            val = obj.item()
            if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
                return None
            return val
            
        # Catch native floats that are infinite (pd.isna doesn't catch inf)
        if isinstance(obj, float) and math.isinf(obj):
             return None
            
        return obj

    @staticmethod
    def _find_nan_path(obj, path="root"):
        import math
        import numpy as np
        import pandas as pd
        
        # Check basic scalar NaN/inf
        is_bad = False
        try:
            if pd.isna(obj) and obj is not None and not isinstance(obj, (list, dict, tuple, pd.Series, np.ndarray, pd.DataFrame)):
                is_bad = True
            elif isinstance(obj, float) and (math.isnan(obj) or math.isinf(obj)):
                is_bad = True
            elif isinstance(obj, (np.floating, np.integer)):
                 val = obj.item()
                 if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
                      is_bad = True
        except:
            pass

        if is_bad:
            return path + f" ({type(obj)}={obj})"
        
        # Recurse
        if isinstance(obj, dict):
            for k, v in obj.items():
                res = UrbanAnalysisService._find_nan_path(v, path + f".{k}")
                if res: return res
        elif isinstance(obj, (list, tuple)):
            for i, v in enumerate(obj):
                res = UrbanAnalysisService._find_nan_path(v, path + f"[{i}]")
                if res: return res
        elif isinstance(obj, (pd.Series, np.ndarray)):
            for i, v in enumerate(obj.tolist()):
                res = UrbanAnalysisService._find_nan_path(v, path + f"[{i}]")
                if res: return res
        return None

    def _process_road_network(self, road_network, lat, lng, rail_network=None, water_network=None):
        """
        Helper to process raw network graphs into frontend-friendly structures.
        """
        if not road_network and not rail_network and not water_network:
            return {"network_stats": {}, "roads": [], "hotspots": [], "compass": []}

        roads_output = []
        hotspots = []
        
        # Helper to get first val if list
        def get_val(val):
            return val[0] if isinstance(val, list) else val

        # Define Traffic Capacity Heuristics (PCU/hr)
        capacity_map = {
            'motorway': 4500, 'trunk': 4000, 'primary': 2500, 'primary_link': 2000,
            'secondary': 1500, 'secondary_link': 1200, 'tertiary': 1000, 'tertiary_link': 800,
            'residential': 400, 'living_street': 150, 'service': 100, 
            'unclassified': 200, 'proposed': 50, 'construction': 50,
            'pedestrian': 0, 'footway': 0, 'cycleway': 0, 'path': 0
        }

        # Human readable categories
        category_map = {
            'motorway': 'Highway', 'trunk': 'Highway', 'primary': 'Arterial',
            'secondary': 'Collector', 'tertiary': 'Collector', 'residential': 'Local',
            'unclassified': 'Local', 'proposed': 'Planned', 'construction': 'Planned',
            'living_street': 'Local', 'service': 'Service', 'pedestrian': 'Pedestrian',
            'footway': 'Pedestrian', 'cycleway': 'Cycle'
        }

        # Process Roads
        if road_network:
            for u, v, k, data in road_network.edges(keys=True, data=True):
                highway_type = get_val(data.get('highway', 'unknown'))
                name = get_val(data.get('name', 'Unnamed Road'))
                
                capacity = capacity_map.get(highway_type, 100)
                category = category_map.get(highway_type, 'Other')
                oneway = data.get('oneway', False)
                
                points = []
                if 'geometry' in data:
                    xs, ys = data['geometry'].xy
                    points = [{"lat": y, "lng": x} for x, y in zip(xs, ys)]
                else:
                    node_u = road_network.nodes[u]
                    node_v = road_network.nodes[v]
                    points = [{"lat": node_u['y'], "lng": node_u['x']}, {"lat": node_v['y'], "lng": node_v['x']}]
                
                roads_output.append({
                    "id": f"road-{u}-{v}-{k}", "name": name, "type": highway_type,
                    "category": category, "estimated_capacity": capacity, "oneway": oneway, "points": points
                })

        # Process Rail (if provided)
        if rail_network:
            for u, v, k, data in rail_network.edges(keys=True, data=True):
                name = get_val(data.get('name', 'Unnamed Rail'))
                r_type = get_val(data.get('railway', 'rail'))
                points = []
                if 'geometry' in data:
                    xs, ys = data['geometry'].xy
                    points = [{"lat": y, "lng": x} for x, y in zip(xs, ys)]
                else:
                    node_u, node_v = rail_network.nodes[u], rail_network.nodes[v]
                    points = [{"lat": node_u['y'], "lng": node_u['x']}, {"lat": node_v['y'], "lng": node_v['x']}]
                
                roads_output.append({
                    "id": f"rail-{u}-{v}-{k}", "name": name, "type": r_type,
                    "category": "rail", "estimated_capacity": 5000, "points": points
                })

        # Process Water (if provided)
        if water_network:
            for u, v, k, data in water_network.edges(keys=True, data=True):
                name = get_val(data.get('name', 'Unnamed Waterway'))
                w_type = get_val(data.get('waterway', 'canal'))
                points = []
                if 'geometry' in data:
                    xs, ys = data['geometry'].xy
                roads_output.append({
                    "id": f"water-{u}-{v}-{k}", "name": name, "type": w_type,
                    "category": "water", "estimated_capacity": 1000, "points": points
                })

        # --- HOTSPOT ANALYSIS (Node Degree) ---
        # This section identifies high-degree nodes (intersections/convergence points)
        # and adds them to the hotspots list.
        if road_network:
            import networkx as nx
            for node_id, node_data in road_network.nodes(data=True):
                degree = road_network.degree(node_id)
                if degree > 2: # Consider nodes with degree > 2 as potential hotspots
                    hotspots.append({
                        "id": f"hotspot-{node_id}", "lat": node_data['y'], "lng": node_data['x'],
                        "type": "convergence" if degree > 4 else "intersection", # Differentiate based on degree
                        "intensity": degree / 8.0 # Normalize intensity for visualization
                    })

        # --- ADVANCED TOPOLOGICAL ANALYSIS ---
        network_stats = {}
        if road_network and len(road_network.edges) > 5:
            import numpy as np
            import networkx as nx
            import osmnx as ox
            try:
                # 1. Orientation Entropy (Gridness)
                # Ensure edges have bearings. Newer OSmnx wants undirected for entropy.
                # In 2.0+, many stats were moved or consolidated.
                entropy = None # Initialize outside try block to prevent UnboundLocalError
                try:
                    # Use road_network (MultiDiGraph) directly. Converting to nx.Graph first caused unpacking errors.
                    G_un = ox.utils_graph.get_undirected(road_network) if hasattr(ox, 'utils_graph') else road_network.to_undirected()
                    G_bear = ox.bearing.add_edge_bearings(G_un)
                    
                    if hasattr(ox.bearing, 'orientation_entropy'):
                        entropy = ox.bearing.orientation_entropy(G_bear)
                    elif hasattr(ox.stats, 'orientation_entropy'):
                        entropy = ox.stats.orientation_entropy(G_bear)
                    
                    if entropy is not None:
                        network_stats['orientation_entropy'] = entropy
                        network_stats['gridness'] = max(0, min(1, 1 - (entropy / 3.5)))
                except Exception as e:
                    print(f"Gridness analysis skipped: {e}")
                
                if entropy is not None:
                    network_stats['orientation_entropy'] = entropy
                    # Invert entropy for "Gridness" score (0 to 1)
                    # Perfect grid ≈ 1.38 entropy (Uniform in 4 dirs). Max entropy ≈ 3.58 (Uniform in 36 bins).
                    network_stats['gridness'] = max(0, min(1, 1 - (entropy / 3.5)))
                
                # 2. Betweenness Centrality (Segments/Edges)
                G_simple = nx.Graph(road_network)
                edge_centrality = nx.edge_betweenness_centrality(G_simple, k=min(len(G_simple.nodes), 50), weight='length')
                
                # Map centrality back to our roads_output
                max_cent = max(edge_centrality.values()) if edge_centrality else 1
                for r in roads_output:
                    parts = r['id'].split('-')
                    if len(parts) >= 3:
                        try:
                            u, v = int(parts[1]), int(parts[2])
                            cent = edge_centrality.get((u, v), edge_centrality.get((v, u), 0))
                            r['centrality'] = cent / max_cent 
                        except: pass
                
                # 3. Circuity
                # Project to UTM for accurate circuity
                G_proj = ox.project_graph(road_network)
                # In 2.0, circuity might be a list of values from ox.stats.circuity
                if hasattr(ox.stats, 'circuity'):
                    circ = ox.stats.circuity(G_proj)
                    if isinstance(circ, (list, np.ndarray)) and len(circ) > 0:
                        network_stats['circuity'] = np.mean(circ)
                    else:
                        network_stats['circuity'] = circ
                elif hasattr(ox.stats, 'circuity_avg'):
                     network_stats['circuity'] = ox.stats.circuity_avg(G_proj)
                
                network_stats['avg_segment_length'] = np.mean([d.get('length', 0) for u, v, k, d in road_network.edges(data=True)])

            except Exception as e:
                print(f"Road Topology Analysis Error: {e}")

        # Directional Compass Data
        compass_bins = [0.0] * 12
        for r in roads_output:
            if not r['points']: continue
            mid = r['points'][len(r['points'])//2]
            d_lat = mid['lat'] - lat
            d_lng = mid['lng'] - lng
            angle = math.degrees(math.atan2(d_lng, d_lat))
            angle = (angle + 360) % 360
            bin_idx = int(angle / 30) % 12
            compass_bins[bin_idx] += r['estimated_capacity']

        max_bin = max(compass_bins) if compass_bins and max(compass_bins) > 0 else 1
        compass_data = [{"angle": i * 30, "intensity": val / max_bin} for i, val in enumerate(compass_bins)]
            
        roads_output.sort(key=lambda x: x['estimated_capacity'], reverse=True)
        
        return {
            "node_count": len(road_network.nodes) if road_network else 0,
            "edge_count": len(road_network.edges) if road_network else 0,
            "roads": roads_output[:5000],
            "hotspots": hotspots,
            "compass": compass_data,
            "network_stats": network_stats
        }

    def analyze_roads(self, lat, lng, radius_km=1):
        """
        Analyzes transport network structure (roads, rail, water) and infers traffic capacity.
        Returns a list of transport segments, hotspots, and directional metrics.
        """
        # 1. Fetch Networks in Parallel
        from airport_planning.data_ingestion import download_network_from_point
        import concurrent.futures
        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as executor:
            f_road = executor.submit(download_network_from_point, lat, lng, dist_meter=radius_km*1000, network_type="drive")
            f_rail = executor.submit(download_network_from_point, lat, lng, dist_meter=radius_km*1000, network_type="rail")
            f_water = executor.submit(download_network_from_point, lat, lng, dist_meter=radius_km*1000, network_type="water")
            
            road_network = f_road.result()
            rail_network = f_rail.result()
            water_network = f_water.result()

        return self._process_road_network(road_network, lat, lng, rail_network, water_network)

    def recommend_building_type(self, lat, lng):
        """
        Recommends a building type based on urban context and sustainability (weather).
        """
        # 1. Get Urban Context (Limited radius for fast recommendation)
        urban_context = self.analyze_urban_context(lat, lng, radius_km=0.5)
        
        # 2. Get Weather Data
        from weather_service import weather_service
        try:
            weather_epw = weather_service.fetch_epw(lat, lng)
            weather_data = weather_service.parse_epw(weather_epw)
        except Exception as e:
            print(f"Weather fetch failed: {e}")
            weather_data = None
            
        except Exception as e:
            print(f"Weather fetch failed: {e}")
            weather_data = None
            
        # 3. Decision Logic (Semantic Reasoning Expert System)
        ranked_types = [{"type": "mixed_use", "score": 50, "reasons": ["Semantic reasoning engine removed. Using default mixed-use fallback."]}]
            
        best_match = ranked_types[0]
        
        # Mapping ID to Display Name
        names = {
            "residential": "Residential Complex",
            "commercial": "Commercial Hub",
            "industrial": "Industrial Facility",
            "healthcare": "Healthcare Center",
            "education": "Educational Campus",
            "mixed_use": "Mixed-Use Development",
            "civic": "Civic & Community Center"
        }
        
        # Extract site insights
        strengths = []
        constraints = []
        
        gsi = urban_context.get('density', {}).get('gsi', 0)
        if gsi > 0.5: strengths.append("High development density supports commercial viability.")
        elif gsi < 0.2: strengths.append("Low density environment provides expansion potential.")
        
        road_count = urban_context.get('road_density', 0)
        if road_count > 50: strengths.append("Excellent road connectivity.")
        elif road_count < 10: constraints.append("Limited accessibility may require infrastructure investment.")
        
        return {
            "recommended_type": best_match['type'],
            "display_name": names.get(best_match['type'], best_match['type'].capitalize()),
            "score": best_match['score'],
            "explanation": " ".join(best_match['reasons'][:3]),
            "recommendations": [
                {
                    **rt,
                    "display_name": names.get(rt['type'], rt['type'].capitalize())
                } for rt in ranked_types
            ],
            "site_insights": {
                "strengths": strengths,
                "constraints": constraints
            },
            "urban_context": urban_context,
            "weather_summary": {
                "avg_temp": f"{sum(weather_data.get('dry_bulb_temperature', [0]))/max(len(weather_data.get('dry_bulb_temperature', [])), 1):.1f}°C" if weather_data else "N/A",
                "avg_wind": f"{sum(weather_data.get('wind_speed', [0]))/max(len(weather_data.get('wind_speed', [])), 1):.1f} m/s" if weather_data else "N/A"
            }
        }

    def analyze_terrain(self, polygon_coords):
        """
        Analyzes terrain within a site boundary using elevation data.
        Returns slope, aspect, and landscaping info.
        """
        import numpy as np
        
        if not polygon_coords or len(polygon_coords) < 3:
            return None
            
        # 1. Compute Bounding Box
        lats = [p['lat'] for p in polygon_coords]
        lngs = [p['lng'] for p in polygon_coords]
        min_lat, max_lat = min(lats), max(lats)
        min_lng, max_lng = min(lngs), max(lngs)
        
        center_lat = (min_lat + max_lat) / 2
        center_lng = (min_lng + max_lng) / 2
        
        # 2. Fetch Elevation Grid
        # Resolution: Aim for ~30m resolution or decent grid size (e.g. 10x10)
        # Determine steps based on meters? 
        # Lat deg ~ 111km. 0.001 deg ~ 111m.
        # If site is small (e.g. 200m), we need fine resolution.
        # Let's request a fixed 10x10 grid for description purposes, or adapt.
        # Fixed 15x15 is existing default in get_elevation_grid
        
        try:
            from airport_planning.data_ingestion import get_elevation_grid
            grid = get_elevation_grid(min_lat, min_lng, max_lat, max_lng, resolution=10)
            grid_np = np.array(grid)
            
            # 3. Calculate Terrain Stats
            min_ele = np.min(grid_np)
            max_ele = np.max(grid_np)
            avg_ele = np.mean(grid_np)
            elevation_range = max_ele - min_ele
            
            # Simple gradients (slope)
            # dy/dx roughly. 
            dy, dx = np.gradient(grid_np)
            slope = np.sqrt(dy**2 + dx**2)
            avg_slope = np.mean(slope)
            
            # Heuristic descriptions
            slope_desc = "Flat"
            if avg_slope > 20: slope_desc = "Steep"
            elif avg_slope > 5: slope_desc = "Hilly"
            elif avg_slope > 2: slope_desc = "Gentle Slope"
            
            # Aspect (General direction of slope)
            # Use gradient sums
            total_dy = np.sum(dy) # North-South change
            total_dx = np.sum(dx) # East-West change
            
            aspect = "Neutral"
            if abs(total_dy) > abs(total_dx):
                aspect = "North" if total_dy > 0 else "South" # Note: grid index increases downwards usually? 
                # Grid [0] is usually min lat? 
                # wait, get_elevation_grid logic:
                # lats = linspace(min, max). index 0 = min lat (South). index N = max lat (North).
                # So if gradient is positive (increasing index -> increasing val), it means higher at North.
                # So slope is UP towards North. 
                # "Facing" usually means looking DOWN result. 
                # If higher at North, it faces South.
                aspect = "South-Facing" if total_dy > 0 else "North-Facing"
            elif abs(total_dx) > abs(total_dy):
                aspect = "West-Facing" if total_dx > 0 else "East-Facing"
                
            if elevation_range < 5: # < 5 meters diff
                aspect = "Flat"
                
        except Exception as e:
            print(f"Terrain calc error: {e}")
            min_ele = 0
            max_ele = 0
            slope_desc = "Unknown"
            aspect = "Unknown"

        # 4. Fetch Landscaping / Environment Data (Filtered)
        from airport_planning.data_ingestion import get_urban_env_data
        # Calculate radius for cache key or broad fetch (approx half diagonal)
        radius = max(max_lat - min_lat, max_lng - min_lng) * 111000 / 2
        env_data = get_urban_env_data(center_lat, center_lng, dist_meter=radius + 200, polygon_coords=polygon_coords)
        
        return {
            "elevation": {
                "min": min_ele,
                "max": max_ele,
                "avg": avg_ele,
                "description": slope_desc,
                "aspect": aspect
            },
            "environment": env_data
        }

    def _analyze_road_adjacency(self, roads, lat, lng, polygon_coords=None):
        """
        Calculates road proximity and suggests access points.
        """
        if not roads:
            return {"primary_frontage": None, "access_points": []}
            
        site_geom = None
        if polygon_coords:
            from shapely.geometry import Point, Polygon as ShapelyPolygon
            try:
                # Convert list of {lat, lng} to shapely polygon
                poly_pts = [(p['lng'], p['lat']) for p in polygon_coords]
                site_geom = ShapelyPolygon(poly_pts)
            except:
                site_geom = Point(lng, lat)
        else:
            from shapely.geometry import Point
            site_geom = Point(lng, lat)
            
        results = []
        for road in roads:
            if not road.get('points'): continue
            
            # Create a MultiLineString for the road
            from shapely.geometry import LineString
            line_pts = [(p['lng'], p['lat']) for p in road['points']]
            if len(line_pts) < 2: continue
            road_line = LineString(line_pts)
            
            # Calculate distance in degrees (approximate)
            dist = site_geom.distance(road_line)
            
            results.append({
                "road_id": road['id'],
                "name": road['name'],
                "category": road['category'],
                "capacity": road['estimated_capacity'],
                "distance": dist * 111000, # convert to meters approx
            })
            
        # Sort by proximity
        results.sort(key=lambda x: x['distance'])
        
        # Primary Frontage: Nearest high-capacity road
        primary = next((r for r in results if r['capacity'] >= 1000), results[0] if results else None)
        # Service Frontage: Nearest low-capacity or service road
        service = next((r for r in results if r['category'] in ['Service', 'Local', 'Residential']), None)
        
        access_points = []
        if primary:
            access_points.append({
                "type": "main_entry",
                "road_id": primary['road_id'],
                "reason": "Adjacent to high-capacity artery"
            })
        if service:
            access_points.append({
                "type": "loading_dock",
                "road_id": service['road_id'],
                "reason": "Adjacent to local/service road"
            })
            
        return {
            "primary_frontage": primary,
            "service_frontage": service,
            "access_points": access_points,
            "all_adjacencies": results[:5]
        }

    def analyze_lot_typology(self, footprints, roads, hotspots=None):
        """
        Classifies building footprints into Interior, Corner, Through, Standard, or Island lots.
        """
        from shapely.geometry import Polygon as ShapelyPolygon, LineString, Point
        import numpy as np

        classified_footprints = []
        hotspots = hotspots or []
        
        # Convert roads to LineStrings and pre-calculate bounds for speed
        road_data = []
        for r in roads:
            if not r.get('points') or len(r['points']) < 2: continue
            pts = [(p['lng'], p['lat']) for p in r['points']]
            line = LineString(pts)
            road_data.append({
                'geom': line,
                'bounds': line.bounds # (minx, miny, maxx, maxy)
            })

        # Convert hotspots to points for quick distance checks
        hotspot_pts = [Point(h['lng'], h['lat']) for h in hotspots]

        print(f"[UrbanAnalysis] Starting Lot Typology Analysis for {len(footprints)} footprints against {len(road_data)} roads and {len(hotspot_pts)} hotspots.")
        
        for fp in footprints:
            if not fp.get('points') or len(fp['points']) < 3:
                fp['typology'] = 'Interior'
                classified_footprints.append(fp)
                continue

            try:
                poly_pts = [(p['lng'], p['lat']) for p in fp['points']]
                fp_poly = ShapelyPolygon(poly_pts)
                centroid = fp_poly.centroid
                
                # Check adjacency to roads (within ~15 meters)
                buffer_dist = 15 / 111000 
                intersection_buffer = 25 / 111000 # Intersections within 25m

                # OPTIMIZATION: Bounding Box Pre-check
                f_minx, f_miny, f_maxx, f_maxy = fp_poly.bounds
                search_box = (f_minx - buffer_dist, f_miny - buffer_dist, f_maxx + buffer_dist, f_maxy + buffer_dist)

                adjacent_roads = []
                for rd in road_data:
                    # Check if road bounds overlap with search box
                    r_minx, r_miny, r_maxx, r_maxy = rd['bounds']
                    
                    if (r_minx > search_box[2] or r_maxx < search_box[0] or 
                        r_miny > search_box[3] or r_maxy < search_box[1]):
                        continue

                    # Precise check
                    if fp_poly.distance(rd['geom']) < buffer_dist:
                        adjacent_roads.append(rd['geom'])

                # Check if near an intersection
                near_intersection = False
                for h_pt in hotspot_pts:
                    if fp_poly.distance(h_pt) < intersection_buffer:
                        near_intersection = True
                        break

                # Typology logic based on frontage count and intersection proximity
                count = len(adjacent_roads)
                
                if count == 0:
                    typology = 'Interior'
                elif count == 1:
                    typology = 'Standard' # Standard frontage
                elif count == 2:
                    if near_intersection:
                        typology = 'Corner'
                    else:
                        typology = 'Through' # Frontage on two streets but far from intersection
                elif count >= 3:
                    typology = 'Island' # Block island or major corner
                else:
                    typology = 'Standard'
                    
                fp['typology'] = typology
                classified_footprints.append(fp)
                
                if len(classified_footprints) % 50 == 0:
                    print(f"[UrbanAnalysis] Classified {len(classified_footprints)}/{len(footprints)} footprints...")
                
            except Exception as e:
                print(f"Error classifying lot: {e}")
                fp['typology'] = 'Standard'
                classified_footprints.append(fp)

        print(f"[UrbanAnalysis] Typology Analysis Complete. Stats: {len(classified_footprints)} classified.")
        from collections import Counter
        stats = Counter([f.get('typology') for f in classified_footprints])
        print(f"[UrbanAnalysis] Breakdown: {dict(stats)}")
        return classified_footprints


    def _enhance_building_classification(self, footprints, pois):
        """
        Uses spatial joins with POIs and refined OSM tags to accurately classify building types.
        """
        from shapely.geometry import Point, Polygon as ShapelyPolygon
        import pandas as pd
        import math
        
        # 1. Create a quick list of POI geometries
        poi_data = []
        for p in pois:
             poi_data.append({
                 'geom': Point(p['coords']['lng'], p['coords']['lat']),
                 'type': p['type']
             })
             
        enhanced = []
        # Proximity buffer (20m in degrees approx)
        proximity_dist = 20 / 111000 
        
        for fp in footprints:
            # Skip if already well classified? No, let's re-verify generic ones.
            current_type = str(fp.get('type') or 'yes').lower()
            
            # Stage 1: Refine from existing tags if the type is generic
            if current_type in ['yes', 'building', 'construction', 'unclassified', 'none', '']:
                tags_to_check = ['shop', 'office', 'amenity', 'leisure', 'tourism', 'religion', 'use', 'commercial']
                for tag in tags_to_check:
                    val = fp.get(tag)
                    if val and val != 'yes' and not pd.isna(val):
                        # Map common values to standard categories
                        v_lower = str(val).lower()
                        if tag in ['shop', 'commercial'] or v_lower in ['retail', 'shop', 'commercial']: 
                            fp['type'] = 'commercial'
                        elif tag == 'office' or v_lower == 'office': 
                            fp['type'] = 'office'
                        elif v_lower in ['school', 'university', 'kindergarten', 'college', 'library']: 
                            fp['type'] = 'education'
                        elif v_lower in ['hospital', 'clinic', 'dentist', 'doctors', 'pharmacy', 'care_home']: 
                            fp['type'] = 'healthcare'
                        elif v_lower in ['place_of_worship', 'church', 'mosque', 'synagogue', 'civic', 'townhall', 'courthouse', 'fire_station']: 
                            fp['type'] = 'civic'
                        elif tag == 'leisure' or v_lower in ['sports_centre', 'stadium', 'pitch', 'gym', 'theatre', 'cinema']: 
                            fp['type'] = 'leisure'
                        elif v_lower in ['industrial', 'warehouse', 'works', 'factory']:
                            fp['type'] = 'industrial'
                        else: 
                            fp['type'] = v_lower
                        break

            # Stage 2: Spatial Join / Proximity with POIs
            current_type = str(fp.get('type') or 'yes').lower()
            if current_type in ['yes', 'building', 'apartments', 'residential', 'none', '']:
                if fp.get('points') and len(fp['points']) >= 3:
                    try:
                        poly_pts = [(p['lng'], p['lat']) for p in fp['points']]
                        fp_poly = ShapelyPolygon(poly_pts)
                        
                        # A. Strict Containment
                        found_match = False
                        for poi in poi_data:
                            if fp_poly.contains(poi['geom']):
                                p_type = poi['type']
                                # Priorities
                                if p_type in ['restaurant', 'cafe', 'shop', 'commercial', 'pub', 'bar']:
                                    fp['type'] = 'commercial'
                                elif p_type == 'office':
                                    fp['type'] = 'office'
                                elif p_type in ['healthcare', 'hospital']:
                                    fp['type'] = 'healthcare'
                                elif p_type in ['education', 'school']:
                                    fp['type'] = 'education'
                                elif p_type == 'leisure':
                                    fp['type'] = 'leisure'
                                found_match = True
                                break
                        
                        # B. Proximity Adoption (If no direct hit, check buffer)
                        if not found_match and proximity_dist > 0:
                            for poi in poi_data:
                                if fp_poly.distance(poi['geom']) < proximity_dist:
                                    p_type = poi['type']
                                    # We adopt proximity types for generic buildings
                                    if p_type in ['shop', 'commercial', 'office', 'restaurant', 'cafe']:
                                        fp['type'] = 'commercial'
                                        found_match = True
                                        break
                                        
                        # Stage 3: Scale-based Heuristics / Residential Defaulting
                        # If still no specialized type found, we check the footprint size
                        if str(fp.get('type') or 'building').lower() in ['yes', 'building', 'apartments', 'residential']:
                            # Heuristic area calculation (approximation)
                            # deg_area * 111000^2 * cos(lat)
                            lat_center = poly_pts[0][1] # use first point as reference
                            cos_lat = math.cos(math.radians(lat_center))
                            area_sqm = fp_poly.area * (111000 * 111000 * cos_lat)
                            
                            if area_sqm < 150:
                                # Small buildings are almost always residential in urban contexts
                                fp['type'] = 'residential'
                            elif area_sqm > 1500:
                                # Large generic buildings are often commercial, warehouse, or civic
                                # If we had no POIs nearby, it's safer to keep as building or mixed
                                pass
                            else:
                                # Standard medium buildings default to residential if no other data
                                fp['type'] = 'residential'

                    except Exception as e:
                        print(f"Error enhancing building: {e}")
            
            enhanced.append(fp)
        return enhanced

    def analyze_walkability(self, lat, lng, minutes=5, speed_kmh=5.0):
        """
        Calculates a walking isochrone polygon from the center point.
        """
        import networkx as nx
        import osmnx as ox
        from shapely.geometry import Point, Polygon, MultiPolygon
        from shapely.ops import unary_union
        from airport_planning.data_ingestion import download_network_from_point
        
        print(f"Analyzing walkability for {lat}, {lng} ({minutes} mins)...")
        
        try:
            # 1. Calculate distance limit based on time
            # Walk speed ~ 5km/h ~ 1.4 m/s ~ 83.3 m/min
            meters_per_minute = speed_kmh * 1000 / 60
            
            # Download radius: we need enough network. 
            # If walk is 5 mins, distance is roughly 420m.
            # Fetch with buffer to ensure we catch enough connectivity.
            download_dist = meters_per_minute * minutes * 1.5
            
            # 2. Download Walk Network
            G = download_network_from_point(lat, lng, dist_meter=download_dist, network_type="walk")
            if not G:
                raise Exception("Failed to load walk network")
                
            # 3. Project graph to a local CRS (UTM) for accurate distance/time calculations
            G_proj = ox.project_graph(G)
            
            # Find center node in projected space
            # Center point projected
            p_center = ox.projection.project_geometry(Point(lng, lat), to_crs=G_proj.graph['crs'])[0]
            center_node = ox.distance.nearest_nodes(G_proj, p_center.x, p_center.y)
            
            # 4. Ego Graph (Isochrone) analysis
            # Ensure travel time is calculated on projected edges
            for u, v, k, data in G_proj.edges(data=True, keys=True):
                # length is now in meters (projected)
                data['time'] = data['length'] / meters_per_minute
                
            # Create subgraph of nodes reachable within 'minutes'
            subgraph = nx.ego_graph(G_proj, center_node, radius=minutes, distance='time')
            
            # 5. Robust Isochrone Polygon
            # Instead of a convex hull (which cuts across "white space"),
            # we buffer the points and union them to create a more realistic "footprint".
            node_points = [Point((data['x'], data['y'])) for node, data in subgraph.nodes(data=True)]
            
            if len(node_points) < 3:
                return None
                
            # Buffer size: roughly half the distance between intersections (e.g. 50m)
            # This creates a "concave" look that follows the network.
            isochrone_poly = unary_union([p.buffer(50) for p in node_points])
            
            # Project back to WGS84 for frontend
            isochrone_poly_wgs = ox.projection.project_geometry(isochrone_poly, crs=G_proj.graph['crs'], to_latlong=True)[0]
            
            if isinstance(isochrone_poly_wgs, Polygon):
                return [{"lat": y, "lng": x} for x, y in isochrone_poly_wgs.exterior.coords]
            elif isinstance(isochrone_poly_wgs, MultiPolygon):
                # Use largest polygon if MultiPolygon
                largest_poly = max(isochrone_poly_wgs.geoms, key=lambda p: p.area)
                return [{"lat": y, "lng": x} for x, y in largest_poly.exterior.coords]
            else:
                 return None

        except Exception as e:
            print(f"Walkability Analysis Error: {e}")
            return None

    def _categorize_pois_smartly(self, pois, logger=None):
        """
        Hybrid categorization: Keyword matching -> AI fallback for 'other'.
        Includes a persistent memory cache to avoid redundant AI calls.
        """
        if not pois:
            return False

        if not hasattr(self, '_poi_id_cache'):
            self._poi_id_cache = {}

        from llm_service import llm_service
        
        # 1. Faster Keyword-based Heuristics
        keywords = {
            # Hospitality
            'hotel': 'hotel', 'inn': 'hotel', 'hostel': 'hotel', 'lodge': 'hotel', 'stay': 'hotel', 'resort': 'hotel',
            # Healthcare
            'clinic': 'healthcare', 'hospital': 'healthcare', 'medical': 'healthcare', 'pharmacy': 'healthcare', 'dentist': 'healthcare', 'wellness': 'healthcare',
            # Office / Corporate
            'office': 'office', 'ltd': 'office', 'corp': 'office', 'inc': 'office', 'business': 'office', 'hq': 'office', 'tower': 'office',
            # Commercial / Finance
            'bank': 'commercial', 'atm': 'commercial', 'insurance': 'commercial',
            # Shop / Retail
            'market': 'shop', 'store': 'shop', 'supermarket': 'shop', 'mall': 'shop', 'boutique': 'shop', 'plaza': 'shop', 'centre': 'shop', 'outlet': 'shop', 'clothing': 'shop',
            # Leisure / Entertainment
            'gym': 'leisure', 'fitness': 'leisure', 'sports': 'leisure', 'park': 'leisure', 'garden': 'leisure', 'theater': 'leisure', 'cinema': 'leisure', 'stadium': 'leisure', 'club': 'leisure', 'playground': 'leisure',
            # Education
            'school': 'education', 'university': 'education', 'college': 'education', 'library': 'education', 'kindergarten': 'education', 'academy': 'education',
            # F&B
            'restaurant': 'restaurant', 'eatery': 'restaurant', 'grill': 'restaurant', 'bistro': 'restaurant', 'kitchen': 'restaurant',
            'cafe': 'cafe', 'coffee': 'cafe', 'bakery': 'cafe', 'espresso': 'cafe', 'starbucks': 'cafe',
            # Transport
            'station': 'transport', 'stop': 'transport', 'terminal': 'transport', 'parking': 'transport', 'garage': 'transport', 'depot': 'transport'
        }

        categorized_any = False
        remaining_candidates = []

        for poi in pois:
            p_type = poi['type']
            p_name = str(poi.get('name', '')).lower()
            
            # If current type is ambiguous or 'other'
            if p_type in ['other', 'unknown', 'yes', 'building', 'point']:
                # 0. Check Cache First
                if poi['id'] in self._poi_id_cache:
                    poi['type'] = self._poi_id_cache[poi['id']]
                    categorized_any = True
                    continue

                matched = False
                # 1. Try keyword matching first
                for kw, cat in keywords.items():
                    if kw in p_name:
                        poi['type'] = cat
                        matched = True
                        categorized_any = True
                        # Update cache for keywords too to be consistent
                        self._poi_id_cache[poi['id']] = cat
                        break
                
                # 2. If still unresolved and has a name, flag for AI fallback
                if not matched and poi.get('name') and poi.get('name') != 'Unknown':
                    remaining_candidates.append(poi)

        # 2. Batch AI Categorization for remaining 'other' POIs
        if remaining_candidates:
            # Limit to top 25 most important/nearby ones for AI (cost/speed balance)
            ai_batch = remaining_candidates[:25] 
            
            if logger is not None:
                short_names = [p.get('name', 'Unknown')[:15] for p in ai_batch]
                logger.append(f"AI Categorizing {len(ai_batch)} POIs: {', '.join(short_names)}...")
            
            with open("backend_debug.log", "a") as f:
                f.write(f"  - AI Categorizing {len(ai_batch)} POIs...\n")
            
            ai_results = llm_service.batch_categorize_pois(ai_batch)
            
            applied_count = 0
            for poi in ai_batch:
                new_cat = ai_results.get(poi['id'])
                if new_cat and new_cat != 'other':
                    if logger is not None:
                        logger.append(f"AI: '{poi.get('name')}' -> {new_cat}")
                    poi['type'] = new_cat
                    self._poi_id_cache[poi['id']] = new_cat # Cache for future
                    categorized_any = True
                    applied_count += 1
            
            if logger is not None:
                 logger.append(f"AI categorization complete. Updated {applied_count}/{len(ai_batch)} POIs.")

        # 3. Translation logic - Translate names to English if they are in another language
        if not hasattr(self, '_poi_translation_cache'):
            self._poi_translation_cache = {}

        # Collect unique names that need translation (avoid translating 'Unknown')
        names_to_translate = list(set([p.get('name') for p in pois if p.get('name') and p.get('name') != 'Unknown' and p.get('name') not in self._poi_translation_cache]))
        
        if names_to_translate:
            # Batch translate
            translations = llm_service.translate_poi_names(names_to_translate)
            if translations:
                self._poi_translation_cache.update(translations)

        # Apply translations from cache
        for poi in pois:
            p_name = poi.get('name')
            if p_name and p_name in self._poi_translation_cache:
                poi['name'] = self._poi_translation_cache[p_name]

        return categorized_any

    def _cluster_pois_by_interaction(self, pois):
        """
        Groups POIs into human-centric interaction clusters.
        """
        if not pois:
            return {}
            
        mapping = {
            'Daily Essentials': ['shop', 'healthcare', 'commercial'],
            'Social & Leisure': ['restaurant', 'cafe', 'leisure', 'hotel'],
            'Education & Culture': ['education', 'museum', 'civic'],
            'Transport & Access': ['transport', 'parking']
        }
        
        clusters = {k: [] for k in mapping.keys()}
        clusters['Other'] = []
        
        for p in pois:
            p_type = p['type']
            found = False
            for group, types in mapping.items():
                if p_type in types:
                    clusters[group].append(p)
                    found = True
                    break
            if not found:
                clusters['Other'].append(p)
        
        # Return summary stats for each cluster
        return {k: {"count": len(v), "items": v[:5]} for k, v in clusters.items() if len(v) > 0}

    def translate_entities(self, entities: List[Dict[str, Any]], target_lang: str) -> List[Dict[str, Any]]:
        """
        Translates 'name' field of entities (POIs, footprints) to target language.
        Stores result in 'names' dictionary: entity['names'][target_lang] = ...
        """
        from llm_service import llm_service
        
        # 1. Filter entities that need translation
        to_translate = []
        for p in entities:
            # Ensure 'names' dict exists
            if 'names' not in p:
                p['names'] = {'original': p.get('name', 'Unknown')}
            
            # Check if we already have the target language from OSM tags
            if target_lang in p['names']:
                continue
                
            n = p.get('name')
            if n and n != 'Unknown' and not n.isdigit(): # Filter out numeric names
                to_translate.append(n)
        
        if not to_translate:
            print(f"[UrbanAnalysis] No entities need translation to {target_lang} (already translated or no valid names).")
            return entities
            
        # 2. Call LLM Service for remaining entities
        print(f"[UrbanAnalysis] Translating {len(to_translate)} entities to {target_lang} via LLM...")
        print(f"[UrbanAnalysis] Sample names to translate: {to_translate[:5]}")
        translations = llm_service.translate_poi_names(to_translate, target_language=target_lang)
        print(f"[UrbanAnalysis] LLM returned {len(translations)} translations. Sample: {list(translations.items())[:3]}")
        
        # 3. Log Untranslated / Issues
        untranslated = []
        for name in to_translate:
            if name not in translations or translations[name] == name:
                # Heuristic: If translation is identical, it might be untranslatable (or just a proper noun)
                # We log it anyway for visibility as requested.
                untranslated.append(name)
        
        if untranslated:
            print("\n" + "!"*50)
            print(f" [Translation] The following {len(untranslated)} terms were returned unchanged (or failed):")
            for t in untranslated[:20]: # Limit log spam
                print(f"  - {t}")
            if len(untranslated) > 20: 
                print(f"  ... and {len(untranslated)-20} more.")
            print("!"*50 + "\n")

        # 4. Update Entities and Cache
        updated_count = 0
        for p in entities:
            n = p.get('name')
            if n and n in translations:
                trans_name = translations[n]
                if 'names' not in p: p['names'] = {}
                p['names'][target_lang] = trans_name
                updated_count += 1
                
                # Update H3 Translation Cache (non-fatal if h3 unavailable)
                try:
                    from h3_service import h3_service
                    p_lat = p.get('coords', {}).get('lat')
                    p_lng = p.get('coords', {}).get('lng')
                    if p_lat and p_lng:
                        h3_idx = h3_service.get_cell(p_lat, p_lng, res=11)
                        cache_key = (h3_idx, target_lang)
                        if cache_key not in self.translation_cache:
                            self.translation_cache[cache_key] = {}
                        self.translation_cache[cache_key][n] = trans_name
                except Exception as h3_err:
                    pass  # H3 cache is optional — translation still succeeds
                    
        print(f"[UrbanAnalysis] Successfully attached {target_lang} translations to {updated_count} entities and updated H3 cache.")

                
        return entities

    # Legacy alias
    def translate_pois(self, pois: List[Dict[str, Any]], target_lang: str) -> List[Dict[str, Any]]:
        return self.translate_entities(pois, target_lang)

    def analyze_identity(self, lat, lng, segformer_data: Dict[str, Any] = None):
        """
        Synthesizes Place Identity by combining Visual (SegFormer), Structural (Map), and Functional (POI) data.
        """
        from llm_service import llm_service
        
        # 1. Gather Context
        # Structure (Roads/Water)
        structure_data = self.analyze_roads(lat, lng, radius_km=0.5)
        
        # Function (POIs)
        # We need a quick fetch of POIs if not provided?
        # Let's assume we re-fetch relevant POIs for this analysis 
        from airport_planning.data_ingestion import get_pois_from_point
        pois = get_pois_from_point(lat, lng, categories=['all'], dist_meter=300)
        poi_clusters = self._cluster_pois_by_interaction(pois)
        
        # Visual (SegFormer)
        # If not provided, we might be missing the "image" part. 
        # But we can still proceed with structure/function.
        
        context = {
            "typology": segformer_data.get('typology') if segformer_data else "Unknown",
            "class_percentages": segformer_data.get('class_percentages') if segformer_data else {},
            "poi_clusters": poi_clusters,
            "transport": {
                "road_count": len(structure_data.get('roads', [])),
                "compass_orientation": structure_data.get('compass', []),
                "connectivity": structure_data.get('network_stats', {})
            },
            "structure": {
                "hotspots": len(structure_data.get('hotspots', [])),
                "hotspot_types": [h['type'] for h in structure_data.get('hotspots', [])]
            }
        }
        
        # 2. Generate Synthesis
        return llm_service.generate_place_identity(context)

    def compute_site_weights(
        self,
        lat: float,
        lng: float,
        polygon_coords: Optional[List[Dict[str, float]]] = None,
        radius_km: float = 0.8,
    ) -> Dict[str, Any]:
        """
        Derives empirical weights (0.0–1.0) for each CLD cluster ID by running
        the existing spatial analysis methods and normalising the numeric outputs.

        Returns:
        {
            "empirical_weights": { "uf_street": 0.8, "m_access": 0.6, ... },
            "data_sources_used": [ "walkability", "poi_density", ... ],
            "confidence": { "uf_street": "high", "s_energy": "inferred", ... },
            "raw": { ... }   ← raw numeric values for debugging
        }
        """
        import concurrent.futures
        weights: Dict[str, float] = {}
        confidence: Dict[str, str] = {}
        raw: Dict[str, Any] = {}
        sources_used: List[str] = []

        def _clamp(v: float) -> float:
            return max(0.0, min(1.0, v))

        # ── 1. Walkability ────────────────────────────────────────────────────
        def _walk():
            try:
                poly = self.analyze_walkability(lat, lng, minutes=5)
                return poly
            except Exception as e:
                print(f"[SiteWeights] walkability error: {e}")
                return None

        # ── 2. POI density ────────────────────────────────────────────────────
        def _pois():
            try:
                result = self.get_places_only(lat, lng, radius_km=min(radius_km, 0.5))
                return result
            except Exception as e:
                print(f"[SiteWeights] POI error: {e}")
                return None

        # ── 3. Road network ───────────────────────────────────────────────────
        def _roads():
            try:
                result = self.analyze_roads(lat, lng, radius_km=radius_km)
                return result
            except Exception as e:
                print(f"[SiteWeights] roads error: {e}")
                return None

        # ── 4. Terrain (only if polygon provided) ─────────────────────────────
        def _terrain():
            if not polygon_coords or len(polygon_coords) < 3:
                return None
            try:
                return self.analyze_terrain(polygon_coords)
            except Exception as e:
                print(f"[SiteWeights] terrain error: {e}")
                return None

        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
            fw = ex.submit(_walk)
            fp = ex.submit(_pois)
            fr = ex.submit(_roads)
            ft = ex.submit(_terrain)
            walk_result  = fw.result()
            poi_result   = fp.result()
            road_result  = fr.result()
            terrain_result = ft.result()

        # ── Map walkability → cluster weights ──────────────────────────────────
        if walk_result and isinstance(walk_result, dict) and walk_result.get("polygon"):
            # Area of 5-min walkability polygon as proxy for pedestrian accessibility
            poly_pts = walk_result["polygon"]
            if poly_pts and len(poly_pts) > 3:
                try:
                    from shapely.geometry import Polygon as SP
                    poly_area = SP([(p["lng"], p["lat"]) for p in poly_pts]).area
                    # 1 deg² ≈ 111²km². 5-min range is typically 0.05–0.15 deg²
                    norm_walk = _clamp(poly_area / 0.15)
                    weights["m_access"]  = norm_walk
                    weights["uf_street"] = _clamp(norm_walk * 0.85)
                    weights["m_type"]    = _clamp(norm_walk * 0.7)
                    confidence.update({"m_access": "high", "uf_street": "high", "m_type": "medium"})
                    raw["walkability_area_deg2"] = poly_area
                    sources_used.append("walkability")
                except Exception as e:
                    print(f"[SiteWeights] walkability polygon error: {e}")
        
        # ── Map POI density → cluster weights ─────────────────────────────────
        if poi_result:
            counts: Dict[str, int] = poi_result.get("counts", {})
            total = max(poi_result.get("count", 1), 1)
            raw["poi_counts"] = counts
            sources_used.append("poi_density")

            # Category → (cluster_id, saturation_count)
            poi_map = {
                "restaurant":  [("c_food", 8)],
                "cafe":        [("c_food", 12), ("c_leisure", 15)],
                "shop":        [("sh_biz", 20), ("c_informal", 25)],
                "commercial":  [("sh_biz", 15), ("economics", 20)],
                "leisure":     [("c_leisure", 10)],
                "tourism":     [("c_identity", 8), ("c_leisure", 15)],
                "education":   [("education", 5)],
                "government":  [("sh_gov", 3)],
                "healthcare":  [("sh_gov", 4)],
                "transport":   [("m_infra", 5), ("m_access", 8)],
                "residential": [("population", 30), ("household", 40)],
            }

            accumulated: Dict[str, float] = {}
            for cat, count in counts.items():
                for cluster_id, saturation in poi_map.get(cat, []):
                    v = _clamp(count / saturation)
                    accumulated[cluster_id] = max(accumulated.get(cluster_id, 0.0), v)
                    confidence[cluster_id] = "high" if count >= 3 else "medium"

            weights.update(accumulated)

            # Overall commercial vibrancy
            commercial_pois = sum(counts.get(k, 0) for k in ["restaurant", "cafe", "shop", "commercial"])
            weights["c_social"]   = _clamp(commercial_pois / 30)
            weights["c_informal"] = _clamp(counts.get("shop", 0) / 25)
            confidence.update({"c_social": "medium", "c_informal": "medium"})

        # ── Map road network → cluster weights ────────────────────────────────
        if road_result:
            roads = road_result.get("roads", [])
            total_capacity = sum(r.get("estimated_capacity", 0) for r in roads)
            edge_count = road_result.get("edge_count", 0)
            gridness = road_result.get("network_stats", {}).get("gridness", 0.0)
            circuity  = road_result.get("network_stats", {}).get("circuity", 1.0)
            raw.update({"road_capacity": total_capacity, "gridness": gridness})
            sources_used.append("road_network")

            weights["m_volume"]   = _clamp(total_capacity / 50000)
            weights["m_friction"] = _clamp(1.0 - min(gridness, 1.0))  # low gridness → high friction
            weights["m_infra"]    = _clamp(edge_count / 300)
            weights["uf_street"]  = max(weights.get("uf_street", 0.0), _clamp(gridness))
            confidence.update({
                "m_volume": "medium", "m_friction": "medium",
                "m_infra": "high" if edge_count > 50 else "low",
                "uf_street": "high",
            })

            # Hotspot density → pedestrian activity proxy
            hotspots = road_result.get("hotspots", [])
            weights["m_behavior"] = _clamp(len(hotspots) / 50)
            confidence["m_behavior"] = "inferred"

        # ── Map terrain → cluster weights ─────────────────────────────────────
        if terrain_result:
            elev = terrain_result.get("elevation", {})
            aspect = elev.get("aspect", "Flat")
            slope_desc = elev.get("description", "Unknown")
            raw["terrain_aspect"] = aspect
            raw["terrain_slope"] = slope_desc
            sources_used.append("terrain")

            slope_w = {"Flat": 0.1, "Gentle Slope": 0.4, "Hilly": 0.7, "Steep": 1.0}.get(slope_desc, 0.2)
            weights["terrain"]  = _clamp(slope_w)
            weights["microclimate"] = _clamp(slope_w * 0.6)
            weights["risk"] = _clamp(slope_w * 0.5)

            is_south = "South" in aspect
            weights["solar"] = 0.8 if is_south else 0.4
            confidence.update({"terrain": "high", "solar": "medium", "microclimate": "inferred", "risk": "inferred"})
            sources_used.append("terrain")

        # ── Infer sustainability from other signals ───────────────────────────
        if "m_volume" in weights:
            weights["s_climate"] = _clamp(weights.get("m_volume", 0) * 0.5)
            weights["s_resil"]   = _clamp(weights.get("terrain", 0.3) * 0.7)
            confidence.update({"s_climate": "inferred", "s_resil": "inferred"})

        return {
            "empirical_weights": {k: round(v, 3) for k, v in weights.items()},
            "data_sources_used": list(set(sources_used)),
            "confidence": confidence,
            "raw": raw,
        }


urban_analysis_service = UrbanAnalysisService()

