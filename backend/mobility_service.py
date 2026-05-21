"""
Mobility & Movement Big Data Analysis Service

Provides 8 analysis methods across 3 layers:
  Layer 1 - Infrastructure: pedestrian quality, cycling score, transit access
  Layer 2 - Activity & Demand: hotspot detection, popular times
  Layer 3 - Flow & Density: movement estimation, cycling flow, gateway analysis
"""

import math
import time
import hashlib
import json
from functools import lru_cache


class MobilityService:
    """Singleton service for mobility & movement analysis."""

    # ── Japan-specific reference data ──────────────────────────────────
    # National modal split averages (MLIT National Transport Survey 2021)
    JAPAN_MODAL_DEFAULTS = {
        "walk": 0.27, "bicycle": 0.15, "transit": 0.28,
        "car": 0.25, "other": 0.05
    }

    # Major station daily ridership lookup (top stations, thousands/day)
    STATION_RIDERSHIP = {
        "shinjuku": 775, "shibuya": 330, "ikebukuro": 559,
        "tokyo": 462, "yokohama": 420, "osaka": 430,
        "umeda": 510, "shinagawa": 370, "ueno": 188,
        "akihabara": 250, "harajuku": 72, "roppongi": 48,
        "kyoto": 200, "kobe": 150, "nagoya": 400,
    }

    # ── Layer 1: Infrastructure Analysis ──────────────────────────────

    def analyze_pedestrian_infrastructure(self, lat, lng, radius_km=1.0):
        """
        Analyzes pedestrian infrastructure quality within radius.
        Returns per-segment quality data + overall Pedestrian Quality Index.
        """
        print(f"[MobilityService] Analyzing pedestrian infrastructure at {lat:.4f}, {lng:.4f}")
        t0 = time.time()
        try:
            import osmnx as ox
            import networkx as nx
            import numpy as np

            # Fetch pedestrian-specific network
            G = ox.graph_from_point((lat, lng), dist=radius_km * 1000, network_type='walk')

            if not G or len(G.edges) == 0:
                return {"quality_index": 0, "segments": [], "stats": {}}

            # Extract segment-level data
            segments = []
            quality_scores = []

            for u, v, k, data in G.edges(keys=True, data=True):
                highway = data.get('highway', 'unknown')
                if isinstance(highway, list):
                    highway = highway[0]

                # Quality metrics
                surface = data.get('surface', 'unknown')
                lit = data.get('lit', 'unknown')
                width = data.get('width', None)
                length = data.get('length', 0)

                # Score this segment (0-100)
                score = 50  # baseline

                # Type bonus
                type_scores = {
                    'pedestrian': 30, 'footway': 25, 'living_street': 20,
                    'path': 15, 'steps': 10, 'residential': 5,
                    'cycleway': 15, 'track': 10
                }
                score += type_scores.get(highway, 0)

                # Surface bonus
                if surface in ('asphalt', 'paved', 'concrete'):
                    score += 10
                elif surface in ('gravel', 'compacted'):
                    score += 5
                elif surface in ('unpaved', 'dirt', 'mud'):
                    score -= 10

                # Lit bonus
                if lit == 'yes':
                    score += 10
                elif lit == 'no':
                    score -= 5

                score = max(0, min(100, score))
                quality_scores.append(score)

                # Get geometry
                points = []
                if 'geometry' in data:
                    xs, ys = data['geometry'].xy
                    points = [{"lat": float(y), "lng": float(x)} for x, y in zip(xs, ys)]
                else:
                    n_u, n_v = G.nodes[u], G.nodes[v]
                    points = [
                        {"lat": n_u['y'], "lng": n_u['x']},
                        {"lat": n_v['y'], "lng": n_v['x']}
                    ]

                segments.append({
                    "id": f"ped-{u}-{v}-{k}",
                    "type": highway,
                    "surface": surface if surface != 'unknown' else None,
                    "lit": lit if lit != 'unknown' else None,
                    "width": float(width) if width else None,
                    "length": round(length, 1),
                    "quality": score,
                    "points": points
                })

            # Fetch crossing data via Overpass
            crossings = self._fetch_crossings(lat, lng, radius_km)

            # Overall quality index
            quality_index = round(float(np.mean(quality_scores)), 1) if quality_scores else 0

            # Stats
            total_length_km = sum(s['length'] for s in segments) / 1000
            dedicated_count = sum(1 for s in segments if s['type'] in ('pedestrian', 'footway', 'path'))
            crossing_count = len(crossings)

            elapsed = time.time() - t0
            print(f"[MobilityService] Pedestrian analysis complete: {len(segments)} segments, "
                  f"QI={quality_index}, {elapsed:.2f}s")

            return self._clean_nans({
                "quality_index": quality_index,
                "segments": segments[:2000],  # cap for performance
                "crossings": crossings,
                "stats": {
                    "total_segments": len(segments),
                    "total_length_km": round(total_length_km, 2),
                    "dedicated_footways": dedicated_count,
                    "crossing_count": crossing_count,
                    "avg_quality": quality_index,
                    "lit_ratio": round(sum(1 for s in segments if s.get('lit') == 'yes') / max(len(segments), 1), 2)
                }
            })

        except Exception as e:
            print(f"[MobilityService] Pedestrian infrastructure error: {e}")
            return {"quality_index": 0, "segments": [], "crossings": [], "stats": {}}

    def analyze_cycling_infrastructure(self, lat, lng, radius_km=1.0):
        """
        Analyzes cycling infrastructure within radius.
        Returns Bike-Friendliness Score + segment data.
        """
        print(f"[MobilityService] Analyzing cycling infrastructure at {lat:.4f}, {lng:.4f}")
        t0 = time.time()
        try:
            import osmnx as ox
            import numpy as np

            # Fetch bike network
            G = ox.graph_from_point((lat, lng), dist=radius_km * 1000, network_type='bike')

            if not G or len(G.edges) == 0:
                return {"bike_score": 0, "segments": [], "stats": {}}

            segments = []
            dedicated_km = 0
            shared_km = 0

            for u, v, k, data in G.edges(keys=True, data=True):
                highway = data.get('highway', 'unknown')
                if isinstance(highway, list):
                    highway = highway[0]

                cycleway = data.get('cycleway', None)
                if isinstance(cycleway, list):
                    cycleway = cycleway[0]

                length = data.get('length', 0)

                # Classify type
                if highway == 'cycleway' or cycleway in ('track', 'lane'):
                    infra_type = 'dedicated'
                    dedicated_km += length / 1000
                elif cycleway in ('shared_lane', 'shared'):
                    infra_type = 'shared'
                    shared_km += length / 1000
                else:
                    infra_type = 'mixed_traffic'

                # Get geometry
                points = []
                if 'geometry' in data:
                    xs, ys = data['geometry'].xy
                    points = [{"lat": float(y), "lng": float(x)} for x, y in zip(xs, ys)]
                else:
                    n_u, n_v = G.nodes[u], G.nodes[v]
                    points = [
                        {"lat": n_u['y'], "lng": n_u['x']},
                        {"lat": n_v['y'], "lng": n_v['x']}
                    ]

                segments.append({
                    "id": f"bike-{u}-{v}-{k}",
                    "road_type": highway,
                    "infra_type": infra_type,
                    "length": round(length, 1),
                    "points": points
                })

            # Fetch bike parking
            bike_parking = self._fetch_bike_parking(lat, lng, radius_km)

            # Compute Bike-Friendliness Score (0-100)
            total_km = dedicated_km + shared_km
            area_km2 = math.pi * radius_km ** 2

            score = 0
            score += min(40, (dedicated_km / max(area_km2, 0.1)) * 20)  # density of dedicated lanes
            score += min(20, (shared_km / max(area_km2, 0.1)) * 10)     # shared lanes contribute less
            score += min(20, len(bike_parking) * 2)                      # parking availability
            score += min(20, (len(segments) / max(area_km2, 0.1)) * 2)   # network connectivity

            bike_score = round(min(100, score), 1)

            elapsed = time.time() - t0
            print(f"[MobilityService] Cycling analysis complete: score={bike_score}, {elapsed:.2f}s")

            return self._clean_nans({
                "bike_score": bike_score,
                "segments": segments[:2000],
                "parking": bike_parking,
                "stats": {
                    "dedicated_lane_km": round(dedicated_km, 2),
                    "shared_lane_km": round(shared_km, 2),
                    "total_network_km": round(total_km, 2),
                    "parking_spots": len(bike_parking),
                    "network_density": round(len(segments) / max(area_km2, 0.1), 1)
                }
            })

        except Exception as e:
            print(f"[MobilityService] Cycling infrastructure error: {e}")
            return {"bike_score": 0, "segments": [], "parking": [], "stats": {}}

    def analyze_transit_access(self, lat, lng, radius_km=1.0):
        """
        Analyzes transit accessibility: stations, bus stops, route density.
        Queries OSM directly for transit features to avoid type mis-classification.
        """
        print(f"[MobilityService] Analyzing transit access at {lat:.4f}, {lng:.4f}")
        t0 = time.time()
        try:
            import osmnx as ox

            # Query OSM directly for transit-specific tags
            transit_tags = {
                'railway': ['station', 'halt', 'tram_stop', 'subway_entrance', 'stop'],
                'public_transport': ['station', 'stop_position', 'platform'],
                'highway': ['bus_stop'],
                'amenity': ['bus_station', 'ferry_terminal']
            }

            dist_m = radius_km * 1000
            stations = []
            seen_ids = set()

            try:
                gdf = ox.features_from_point((lat, lng), tags=transit_tags, dist=dist_m)
                if not gdf.empty:
                    for idx, row in gdf.iterrows():
                        fid = str(idx[1]) if isinstance(idx, tuple) else str(idx)
                        if fid in seen_ids:
                            continue
                        seen_ids.add(fid)

                        centroid = row.geometry.centroid if hasattr(row.geometry, 'centroid') else row.geometry

                        # Determine station type
                        railway_val = row.get('railway', None)
                        pt_val = row.get('public_transport', None)
                        hw_val = row.get('highway', None)
                        amenity_val = row.get('amenity', None)

                        import pandas as pd
                        rail_vals = {'station', 'halt', 'subway_entrance', 'stop'}
                        is_rail = (not pd.isna(railway_val) and railway_val in rail_vals)
                        is_tram = (not pd.isna(railway_val) and railway_val == 'tram_stop')
                        is_bus = (not pd.isna(hw_val) and hw_val == 'bus_stop') or \
                                 (not pd.isna(amenity_val) and amenity_val == 'bus_station')

                        if is_rail:
                            station_type = 'rail'
                        elif is_tram:
                            station_type = 'tram'
                        elif is_bus:
                            station_type = 'bus'
                        else:
                            station_type = 'transit'

                        # Name extraction
                        p_name = row.get('name', None)
                        if pd.isna(p_name):
                            p_name = row.get('name:en', None)
                        if pd.isna(p_name):
                            p_name = 'Unknown Stop'

                        # Look up ridership estimate
                        name_lower = str(p_name).lower()
                        ridership = None
                        for key, val in self.STATION_RIDERSHIP.items():
                            if key in name_lower:
                                ridership = val * 1000
                                break

                        # Heuristic: rail stations in Japan typically have high ridership
                        if ridership is None and station_type == 'rail':
                            ridership = 20000  # default estimate for unnamed rail

                        stations.append({
                            "id": fid,
                            "name": str(p_name),
                            "type": station_type,
                            "coords": {"lat": float(centroid.y), "lng": float(centroid.x)},
                            "estimated_daily_ridership": ridership,
                            "is_gateway": ridership is not None and ridership > 50000
                        })

            except Exception as e_osm:
                print(f"[MobilityService] OSM transit query failed, falling back: {e_osm}")
                # Fallback: use get_nearby_poi with broader type matching
                from airport_planning.data_ingestion import get_nearby_poi
                all_pois = get_nearby_poi(lat, lng, radius_km=radius_km)

                transit_keywords = {'station', 'subway', 'tram', 'bus', 'halt', 'stop', 'platform', 'rail', '駅', 'バス'}
                for poi in all_pois:
                    poi_type = poi.get('type', '')
                    poi_name = poi.get('name', '')
                    is_transit = poi_type in {'station', 'subway_entrance', 'tram_stop', 'bus_station',
                                               'bus_stop', 'halt', 'stop_position', 'platform'}
                    is_transit = is_transit or any(kw in poi_name.lower() for kw in transit_keywords)
                    is_transit = is_transit or any(kw in poi_type.lower() for kw in transit_keywords)

                    if is_transit:
                        name_lower = poi_name.lower()
                        ridership = None
                        for key, val in self.STATION_RIDERSHIP.items():
                            if key in name_lower:
                                ridership = val * 1000
                                break

                        s_type = 'rail' if poi_type in ('station', 'subway_entrance', 'halt') or '駅' in poi_name else 'bus'

                        stations.append({
                            "id": poi['id'],
                            "name": poi_name,
                            "type": s_type,
                            "coords": poi['coords'],
                            "estimated_daily_ridership": ridership,
                            "is_gateway": ridership is not None and ridership > 50000
                        })

            # Transit density
            area_km2 = math.pi * radius_km ** 2
            transit_density = len(stations) / max(area_km2, 0.01)

            # Walking distance to nearest station
            nearest_dist = float('inf')
            for s in stations:
                d = self._haversine(lat, lng, s['coords']['lat'], s['coords']['lng'])
                nearest_dist = min(nearest_dist, d)

            if nearest_dist == float('inf'):
                nearest_dist = None

            # Identify gateways (major entry/exit points for the area)
            gateways = [s for s in stations if s.get('is_gateway')]

            elapsed = time.time() - t0
            print(f"[MobilityService] Transit access complete: {len(stations)} stops, "
                  f"{len(gateways)} gateways, {elapsed:.2f}s")

            return self._clean_nans({
                "stations": stations,
                "gateways": gateways,
                "stats": {
                    "total_stops": len(stations),
                    "rail_stations": sum(1 for s in stations if s['type'] == 'rail'),
                    "bus_stops": sum(1 for s in stations if s['type'] == 'bus'),
                    "transit_density": round(transit_density, 1),
                    "nearest_station_m": round(nearest_dist) if nearest_dist else None,
                    "gateway_count": len(gateways)
                }
            })

        except Exception as e:
            print(f"[MobilityService] Transit access error: {e}")
            return {"stations": [], "gateways": [], "stats": {}}

    # ── Layer 2: Activity & Demand Signals ────────────────────────────

    def analyze_activity_hotspots(self, lat, lng, radius_km=1.0):
        """
        Detects activity hotspots using DBSCAN clustering on POI locations.
        Returns ranked clusters with centroid, intensity, and composition.
        """
        print(f"[MobilityService] Detecting activity hotspots at {lat:.4f}, {lng:.4f}")
        t0 = time.time()
        try:
            from airport_planning.data_ingestion import get_nearby_poi
            import numpy as np

            pois = get_nearby_poi(lat, lng, radius_km=radius_km)
            if not pois or len(pois) < 3:
                return {"hotspots": [], "stats": {}}

            # Extract coordinates for clustering
            coords = np.array([[p['coords']['lat'], p['coords']['lng']] for p in pois])

            # DBSCAN clustering (eps in degrees ~50m)
            from sklearn.cluster import DBSCAN
            eps_deg = 50 / 111000  # ~50 meters in degrees
            clustering = DBSCAN(eps=eps_deg, min_samples=3).fit(coords)

            labels = clustering.labels_
            unique_labels = set(labels) - {-1}  # remove noise

            hotspots = []
            for label in unique_labels:
                mask = labels == label
                cluster_coords = coords[mask]
                cluster_pois = [pois[i] for i in range(len(pois)) if mask[i]]

                centroid_lat = float(np.mean(cluster_coords[:, 0]))
                centroid_lng = float(np.mean(cluster_coords[:, 1]))

                # Cluster radius (max distance from centroid)
                dists = [self._haversine(centroid_lat, centroid_lng, c[0], c[1]) for c in cluster_coords]
                cluster_radius = max(dists) if dists else 50

                # Type diversity
                types = set(p['type'] for p in cluster_pois)

                # Activity intensity (more POIs + more diverse = more active)
                intensity = min(1.0, (len(cluster_pois) / 20) * (len(types) / 5))

                hotspots.append({
                    "id": f"hotspot-{label}",
                    "centroid": {"lat": centroid_lat, "lng": centroid_lng},
                    "radius_m": round(cluster_radius, 1),
                    "poi_count": len(cluster_pois),
                    "diversity": len(types),
                    "intensity": round(intensity, 3),
                    "top_types": list(types)[:5],
                    "sample_names": [p['name'] for p in cluster_pois if p['name'] != 'Unknown'][:5]
                })

            # Sort by intensity
            hotspots.sort(key=lambda h: h['intensity'], reverse=True)

            elapsed = time.time() - t0
            print(f"[MobilityService] Hotspot detection complete: {len(hotspots)} clusters, {elapsed:.2f}s")

            return self._clean_nans({
                "hotspots": hotspots[:20],  # top 20
                "stats": {
                    "total_pois_analyzed": len(pois),
                    "clusters_found": len(hotspots),
                    "noise_pois": int(sum(labels == -1)),
                    "max_intensity": hotspots[0]['intensity'] if hotspots else 0
                }
            })

        except ImportError:
            print("[MobilityService] sklearn not available, using simple grid clustering")
            return self._simple_grid_hotspots(lat, lng, radius_km)
        except Exception as e:
            print(f"[MobilityService] Hotspot detection error: {e}")
            return {"hotspots": [], "stats": {}}

    def analyze_popular_times(self, lat, lng, radius_km=0.5):
        """
        Estimates temporal activity patterns based on land-use mix.
        Uses POI categorization to model when areas are busy.
        (Optional: Google Popular Times via populartimes lib if available)
        """
        print(f"[MobilityService] Analyzing temporal patterns at {lat:.4f}, {lng:.4f}")
        try:
            from airport_planning.data_ingestion import get_nearby_poi

            pois = get_nearby_poi(lat, lng, radius_km=radius_km)

            # Categorize POIs into time-of-day activity profiles
            # Each type has a characteristic temporal profile
            profiles = {
                'office': [0, 0, 0, 0, 0, 0, 10, 40, 90, 100, 95, 85, 60, 85, 95, 100, 90, 50, 20, 5, 0, 0, 0, 0],
                'restaurant': [0, 0, 0, 0, 0, 0, 5, 10, 15, 20, 30, 70, 100, 60, 30, 20, 30, 70, 100, 80, 50, 30, 10, 0],
                'cafe': [0, 0, 0, 0, 0, 0, 10, 40, 80, 100, 90, 70, 60, 70, 80, 70, 50, 30, 15, 5, 0, 0, 0, 0],
                'shop': [0, 0, 0, 0, 0, 0, 0, 5, 15, 40, 70, 90, 100, 95, 90, 85, 80, 70, 50, 30, 10, 0, 0, 0],
                'station': [0, 0, 0, 5, 10, 30, 60, 90, 100, 70, 40, 30, 30, 30, 40, 50, 70, 100, 90, 60, 30, 15, 5, 0],
                'school': [0, 0, 0, 0, 0, 0, 10, 40, 90, 100, 95, 80, 60, 80, 95, 90, 50, 15, 5, 0, 0, 0, 0, 0],
                'residential': [5, 3, 2, 2, 3, 10, 30, 50, 30, 15, 10, 15, 20, 15, 10, 15, 25, 40, 60, 80, 90, 70, 30, 10],
                'park': [0, 0, 0, 0, 0, 5, 20, 40, 50, 60, 70, 80, 80, 70, 60, 55, 60, 70, 50, 30, 15, 5, 0, 0],
                'default': [5, 3, 2, 2, 3, 5, 15, 30, 50, 60, 65, 70, 70, 65, 60, 55, 50, 55, 60, 50, 35, 20, 10, 5],
            }

            # Aggregate profile based on POI mix
            import numpy as np
            aggregate = np.zeros(24)
            type_counts = {}

            for poi in pois:
                p_type = poi.get('type', 'default')
                type_counts[p_type] = type_counts.get(p_type, 0) + 1

                # Map to profile
                if p_type in profiles:
                    profile = profiles[p_type]
                elif 'restaurant' in p_type or 'food' in p_type or p_type == 'fast_food':
                    profile = profiles['restaurant']
                elif p_type in ('bar', 'pub', 'nightclub'):
                    profile = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 15, 20, 15, 10, 15, 20, 40, 70, 90, 100, 80, 50, 20]
                elif p_type in ('supermarket', 'convenience'):
                    profile = profiles['shop']
                else:
                    profile = profiles['default']

                aggregate += np.array(profile)

            # Normalize to 0-100
            max_val = aggregate.max() if aggregate.max() > 0 else 1
            hourly = [round(float(v / max_val * 100), 1) for v in aggregate]

            # Find peaks
            peak_hour = int(np.argmax(aggregate))
            morning_peak = int(np.argmax(aggregate[6:10])) + 6
            evening_peak = int(np.argmax(aggregate[16:21])) + 16

            return self._clean_nans({
                "hourly_profile": hourly,
                "peak_hour": peak_hour,
                "morning_peak": morning_peak,
                "evening_peak": evening_peak,
                "dominant_types": sorted(type_counts.items(), key=lambda x: -x[1])[:5],
                "data_source": "land_use_model"
            })

        except Exception as e:
            print(f"[MobilityService] Popular times error: {e}")
            return {"hourly_profile": [50] * 24, "data_source": "fallback"}

    # ── Layer 3: Flow & Density Estimation ────────────────────────────

    def estimate_movement_flows(self, lat, lng, radius_km=0.8):
        """
        Estimates pedestrian movement flows using betweenness centrality
        weighted by activity hotspot proximity.
        Returns desire lines + corridor segments with flow intensity.
        """
        print(f"[MobilityService] Estimating movement flows at {lat:.4f}, {lng:.4f}")
        t0 = time.time()
        try:
            import osmnx as ox
            import networkx as nx
            import numpy as np

            # Build pedestrian network
            G = ox.graph_from_point((lat, lng), dist=radius_km * 1000, network_type='walk')

            if not G or len(G.edges) < 5:
                return {"desire_lines": [], "corridors": [], "stats": {}}

            # Get hotspots for weighting
            hotspot_data = self.analyze_activity_hotspots(lat, lng, radius_km)
            hotspots = hotspot_data.get('hotspots', [])

            # Get transit gateways for weighting
            transit_data = self.analyze_transit_access(lat, lng, radius_km)
            gateways = transit_data.get('gateways', [])
            all_stations = transit_data.get('stations', [])

            # Compute edge betweenness centrality
            G_simple = nx.Graph(G)
            k_sample = min(len(G_simple.nodes), 100)
            edge_centrality = nx.edge_betweenness_centrality(
                G_simple, k=k_sample, weight='length'
            )

            # Normalize centrality
            max_cent = max(edge_centrality.values()) if edge_centrality else 1

            # Build corridor segments with flow intensity
            corridors = []
            for (u, v), cent in edge_centrality.items():
                intensity = cent / max_cent

                # Weight by proximity to hotspots and gateways
                node_u = G_simple.nodes[u]
                node_v = G_simple.nodes[v]
                mid_lat = (node_u['y'] + node_v['y']) / 2
                mid_lng = (node_u['x'] + node_v['x']) / 2

                # Hotspot proximity boost
                for hs in hotspots:
                    dist = self._haversine(mid_lat, mid_lng,
                                           hs['centroid']['lat'], hs['centroid']['lng'])
                    if dist < 300:  # within 300m of hotspot
                        intensity *= (1 + hs['intensity'] * 0.5)

                # Gateway proximity boost
                for gw in gateways:
                    dist = self._haversine(mid_lat, mid_lng,
                                           gw['coords']['lat'], gw['coords']['lng'])
                    if dist < 500:  # within 500m of gateway
                        intensity *= 1.3

                intensity = min(1.0, intensity)

                # Only include segments with meaningful flow
                if intensity > 0.05:
                    # Get edge data for geometry
                    edge_data = None
                    for ek, ed in G[u][v].items() if u in G and v in G[u] else []:
                        edge_data = ed
                        break
                    if edge_data is None:
                        for ek in G.edges(keys=True, data=True):
                            if (ek[0] == u and ek[1] == v) or (ek[0] == v and ek[1] == u):
                                edge_data = ek[3]
                                break

                    points = []
                    if edge_data and 'geometry' in edge_data:
                        xs, ys = edge_data['geometry'].xy
                        points = [{"lat": float(y), "lng": float(x)} for x, y in zip(xs, ys)]
                    else:
                        points = [
                            {"lat": node_u['y'], "lng": node_u['x']},
                            {"lat": node_v['y'], "lng": node_v['x']}
                        ]

                    corridors.append({
                        "id": f"flow-{u}-{v}",
                        "intensity": round(intensity, 3),
                        "points": points
                    })

            # Sort by intensity for frontend rendering (high on top)
            corridors.sort(key=lambda c: c['intensity'], reverse=True)

            # Generate desire lines (arcs between gateways/stations and hotspots)
            desire_lines = []
            source_nodes = gateways if gateways else all_stations[:5]

            for src in source_nodes:
                for hs in hotspots[:10]:
                    dist = self._haversine(
                        src['coords']['lat'], src['coords']['lng'],
                        hs['centroid']['lat'], hs['centroid']['lng']
                    )
                    if dist < radius_km * 1500:  # within extended radius
                        # Volume = function of station ridership and hotspot intensity
                        ridership = src.get('estimated_daily_ridership', 5000) or 5000
                        volume = min(1.0, (ridership / 100000) * hs['intensity'])

                        desire_lines.append({
                            "id": f"desire-{src['id']}-{hs['id']}",
                            "origin": src['coords'],
                            "destination": hs['centroid'],
                            "origin_name": src.get('name', 'Station'),
                            "dest_name": hs.get('sample_names', ['Area'])[0] if hs.get('sample_names') else 'Area',
                            "volume": round(volume, 3),
                            "distance_m": round(dist)
                        })

            desire_lines.sort(key=lambda d: d['volume'], reverse=True)

            elapsed = time.time() - t0
            print(f"[MobilityService] Movement flow estimation complete: "
                  f"{len(corridors)} corridors, {len(desire_lines)} desire lines, {elapsed:.2f}s")

            return self._clean_nans({
                "desire_lines": desire_lines[:30],
                "corridors": corridors[:1500],
                "stats": {
                    "total_corridors": len(corridors),
                    "high_flow_corridors": sum(1 for c in corridors if c['intensity'] > 0.5),
                    "desire_line_count": len(desire_lines),
                    "analysis_time_s": round(elapsed, 2)
                }
            })

        except Exception as e:
            print(f"[MobilityService] Movement flow error: {e}")
            import traceback
            traceback.print_exc()
            return {"desire_lines": [], "corridors": [], "stats": {}}

    def estimate_cycling_flows(self, lat, lng, radius_km=0.8):
        """
        Estimates cycling movement flows using betweenness centrality on bike network.
        """
        print(f"[MobilityService] Estimating cycling flows at {lat:.4f}, {lng:.4f}")
        t0 = time.time()
        try:
            import osmnx as ox
            import networkx as nx

            G = ox.graph_from_point((lat, lng), dist=radius_km * 1000, network_type='bike')
            if not G or len(G.edges) < 5:
                return {"corridors": [], "stats": {}}

            G_simple = nx.Graph(G)
            k_sample = min(len(G_simple.nodes), 80)
            edge_centrality = nx.edge_betweenness_centrality(
                G_simple, k=k_sample, weight='length'
            )

            max_cent = max(edge_centrality.values()) if edge_centrality else 1

            corridors = []
            for (u, v), cent in edge_centrality.items():
                intensity = cent / max_cent
                if intensity > 0.05:
                    node_u, node_v = G_simple.nodes[u], G_simple.nodes[v]
                    edge_data = None
                    for ek in G.edges(keys=True, data=True):
                        if (ek[0] == u and ek[1] == v) or (ek[0] == v and ek[1] == u):
                            edge_data = ek[3]
                            break

                    points = []
                    if edge_data and 'geometry' in edge_data:
                        xs, ys = edge_data['geometry'].xy
                        points = [{"lat": float(y), "lng": float(x)} for x, y in zip(xs, ys)]
                    else:
                        points = [
                            {"lat": node_u['y'], "lng": node_u['x']},
                            {"lat": node_v['y'], "lng": node_v['x']}
                        ]

                    corridors.append({
                        "id": f"bikeflow-{u}-{v}",
                        "intensity": round(intensity, 3),
                        "points": points
                    })

            corridors.sort(key=lambda c: c['intensity'], reverse=True)

            elapsed = time.time() - t0
            print(f"[MobilityService] Cycling flow complete: {len(corridors)} corridors, {elapsed:.2f}s")

            return self._clean_nans({
                "corridors": corridors[:1500],
                "stats": {
                    "total_corridors": len(corridors),
                    "high_flow": sum(1 for c in corridors if c['intensity'] > 0.5),
                    "analysis_time_s": round(elapsed, 2)
                }
            })

        except Exception as e:
            print(f"[MobilityService] Cycling flow error: {e}")
            return {"corridors": [], "stats": {}}

    def analyze_gateway_flows(self, lat, lng, radius_km=1.5):
        """
        Analyzes in/out movement through gateway nodes at the study area boundary.
        Returns directional flow data for gateway arrows visualization.
        """
        print(f"[MobilityService] Analyzing gateway flows at {lat:.4f}, {lng:.4f}")
        try:
            import osmnx as ox
            import numpy as np

            # Get transit data (stations = potential gateways)
            transit = self.analyze_transit_access(lat, lng, radius_km)
            stations = transit.get('stations', [])

            # Get road boundary crossings via the road network
            gateways = []

            # 1. Transit gateways (stations)
            for s in stations:
                dist = self._haversine(lat, lng, s['coords']['lat'], s['coords']['lng'])
                # Direction from center
                bearing = self._bearing(lat, lng, s['coords']['lat'], s['coords']['lng'])
                direction = self._bearing_to_compass(bearing)

                # Estimate flow volume based on ridership or stop importance
                ridership = s.get('estimated_daily_ridership')
                if ridership:
                    flow = min(1.0, ridership / 500000)
                elif s['type'] == 'rail':
                    flow = 0.4
                else:
                    flow = 0.15

                gateways.append({
                    "id": f"gw-{s['id']}",
                    "name": s['name'],
                    "type": f"transit_{s['type']}",
                    "coords": s['coords'],
                    "direction": direction,
                    "bearing": round(bearing, 1),
                    "distance_from_center_m": round(dist),
                    "flow_volume": round(flow, 3),
                    "is_primary": flow > 0.3
                })

            # 2. Road gateways (major roads at area boundary)
            try:
                G = ox.graph_from_point((lat, lng), dist=radius_km * 1000, network_type='drive')
                if G:
                    # Find nodes at the edge of the network (boundary nodes)
                    for node_id, node_data in G.nodes(data=True):
                        node_lat, node_lng = node_data['y'], node_data['x']
                        dist = self._haversine(lat, lng, node_lat, node_lng)

                        # Only consider nodes near the boundary (80-100% of radius)
                        if dist > radius_km * 800 and dist < radius_km * 1100:
                            degree = G.degree(node_id)
                            if degree >= 2:  # significant road connections
                                # Check if connected to major roads
                                max_capacity = 0
                                road_name = 'Unnamed Road'
                                for _, _, data in G.edges(node_id, data=True):
                                    hw = data.get('highway', 'unknown')
                                    if isinstance(hw, list):
                                        hw = hw[0]
                                    cap_map = {
                                        'motorway': 4500, 'trunk': 4000, 'primary': 2500,
                                        'secondary': 1500, 'tertiary': 1000
                                    }
                                    cap = cap_map.get(hw, 0)
                                    if cap > max_capacity:
                                        max_capacity = cap
                                        rn = data.get('name', 'Unnamed Road')
                                        if isinstance(rn, list):
                                            rn = rn[0]
                                        road_name = rn

                                if max_capacity >= 1000:  # at least tertiary
                                    bearing = self._bearing(lat, lng, node_lat, node_lng)
                                    flow = min(1.0, max_capacity / 5000)

                                    gateways.append({
                                        "id": f"gw-road-{node_id}",
                                        "name": road_name,
                                        "type": "road",
                                        "coords": {"lat": node_lat, "lng": node_lng},
                                        "direction": self._bearing_to_compass(bearing),
                                        "bearing": round(bearing, 1),
                                        "distance_from_center_m": round(dist),
                                        "flow_volume": round(flow, 3),
                                        "is_primary": flow > 0.5
                                    })
            except Exception as e:
                print(f"[MobilityService] Road gateway analysis skipped: {e}")

            # Deduplicate nearby gateways (within 200m)
            gateways = self._deduplicate_gateways(gateways, min_dist=200)

            # Sort by flow volume
            gateways.sort(key=lambda g: g['flow_volume'], reverse=True)

            return self._clean_nans({
                "gateways": gateways[:20],
                "stats": {
                    "total_gateways": len(gateways),
                    "transit_gateways": sum(1 for g in gateways if 'transit' in g['type']),
                    "road_gateways": sum(1 for g in gateways if g['type'] == 'road'),
                    "primary_gateways": sum(1 for g in gateways if g.get('is_primary'))
                }
            })

        except Exception as e:
            print(f"[MobilityService] Gateway flow error: {e}")
            return {"gateways": [], "stats": {}}

    # ── Full Analysis (combines all methods) ──────────────────────────

    def analyze_full(self, lat, lng, radius_km=1.0):
        """
        Runs all mobility analyses and returns combined results.
        Heavy operation — use job_manager for async execution.
        """
        print(f"[MobilityService] Running FULL mobility analysis at {lat:.4f}, {lng:.4f}")
        t0 = time.time()

        import concurrent.futures

        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
            f_ped = executor.submit(self.analyze_pedestrian_infrastructure, lat, lng, radius_km)
            f_bike = executor.submit(self.analyze_cycling_infrastructure, lat, lng, radius_km)
            f_hotspots = executor.submit(self.analyze_activity_hotspots, lat, lng, radius_km)
            f_temporal = executor.submit(self.analyze_popular_times, lat, lng, min(radius_km, 0.5))

            pedestrian = f_ped.result()
            cycling = f_bike.result()
            hotspots = f_hotspots.result()
            temporal = f_temporal.result()

        # These depend on results above, run sequentially
        flow = self.estimate_movement_flows(lat, lng, min(radius_km, 0.8))
        gateways = self.analyze_gateway_flows(lat, lng, min(radius_km, 1.5))

        elapsed = time.time() - t0
        print(f"[MobilityService] Full analysis complete in {elapsed:.2f}s")

        return {
            "infrastructure": {
                "pedestrian": pedestrian,
                "cycling": cycling
            },
            "activity": {
                "hotspots": hotspots,
                "temporal": temporal
            },
            "flow": flow,
            "gateways": gateways,
            "meta": {
                "lat": lat,
                "lng": lng,
                "radius_km": radius_km,
                "analysis_time_s": round(elapsed, 2)
            }
        }

    # ── Helper Methods ────────────────────────────────────────────────

    def _fetch_crossings(self, lat, lng, radius_km):
        """Fetch pedestrian crossings from OSM via Overpass."""
        try:
            import osmnx as ox
            tags = {'highway': 'crossing'}
            gdf = ox.features_from_point((lat, lng), tags=tags, dist=radius_km * 1000)
            crossings = []
            for idx, row in gdf.iterrows():
                centroid = row.geometry.centroid
                crossings.append({
                    "lat": float(centroid.y),
                    "lng": float(centroid.x),
                    "type": row.get('crossing', 'unknown')
                })
            return crossings[:100]
        except Exception:
            return []

    def _fetch_bike_parking(self, lat, lng, radius_km):
        """Fetch bicycle parking from OSM."""
        try:
            import osmnx as ox
            tags = {'amenity': 'bicycle_parking'}
            gdf = ox.features_from_point((lat, lng), tags=tags, dist=radius_km * 1000)
            parking = []
            for idx, row in gdf.iterrows():
                centroid = row.geometry.centroid
                parking.append({
                    "lat": float(centroid.y),
                    "lng": float(centroid.x),
                    "capacity": row.get('capacity', None)
                })
            return parking[:50]
        except Exception:
            return []

    def _simple_grid_hotspots(self, lat, lng, radius_km):
        """Fallback hotspot detection without sklearn."""
        try:
            from airport_planning.data_ingestion import get_nearby_poi
            pois = get_nearby_poi(lat, lng, radius_km=radius_km)

            # Simple grid-based clustering
            grid_size = 0.002  # ~200m in degrees
            grid = {}
            for p in pois:
                key = (round(p['coords']['lat'] / grid_size) * grid_size,
                       round(p['coords']['lng'] / grid_size) * grid_size)
                if key not in grid:
                    grid[key] = []
                grid[key].append(p)

            hotspots = []
            for (g_lat, g_lng), cell_pois in grid.items():
                if len(cell_pois) >= 3:
                    types = set(p['type'] for p in cell_pois)
                    intensity = min(1.0, len(cell_pois) / 15)
                    hotspots.append({
                        "id": f"grid-{g_lat:.4f}-{g_lng:.4f}",
                        "centroid": {"lat": g_lat, "lng": g_lng},
                        "radius_m": 100,
                        "poi_count": len(cell_pois),
                        "diversity": len(types),
                        "intensity": round(intensity, 3),
                        "top_types": list(types)[:5],
                        "sample_names": [p['name'] for p in cell_pois if p['name'] != 'Unknown'][:3]
                    })

            hotspots.sort(key=lambda h: h['intensity'], reverse=True)
            return {"hotspots": hotspots[:20], "stats": {"total_pois_analyzed": len(pois), "clusters_found": len(hotspots)}}
        except Exception:
            return {"hotspots": [], "stats": {}}

    def _deduplicate_gateways(self, gateways, min_dist=200):
        """Remove gateways that are too close together, keeping the higher-flow one."""
        if not gateways:
            return gateways

        result = []
        for gw in sorted(gateways, key=lambda g: -g['flow_volume']):
            too_close = False
            for existing in result:
                d = self._haversine(
                    gw['coords']['lat'], gw['coords']['lng'],
                    existing['coords']['lat'], existing['coords']['lng']
                )
                if d < min_dist:
                    too_close = True
                    break
            if not too_close:
                result.append(gw)
        return result

    @staticmethod
    def _haversine(lat1, lng1, lat2, lng2):
        """Returns distance in meters between two lat/lng points."""
        R = 6371000
        phi1, phi2 = math.radians(lat1), math.radians(lat2)
        dphi = math.radians(lat2 - lat1)
        dlam = math.radians(lng2 - lng1)
        a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2) ** 2
        return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))

    @staticmethod
    def _bearing(lat1, lng1, lat2, lng2):
        """Returns bearing in degrees from point 1 to point 2."""
        phi1, phi2 = math.radians(lat1), math.radians(lat2)
        dlam = math.radians(lng2 - lng1)
        x = math.sin(dlam) * math.cos(phi2)
        y = math.cos(phi1) * math.sin(phi2) - math.sin(phi1) * math.cos(phi2) * math.cos(dlam)
        return (math.degrees(math.atan2(x, y)) + 360) % 360

    @staticmethod
    def _bearing_to_compass(bearing):
        """Converts bearing degrees to compass direction."""
        dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
        idx = round(bearing / 45) % 8
        return dirs[idx]

    @staticmethod
    def _clean_nans(obj):
        """Clean NaN/inf values for JSON serialization."""
        import numpy as np
        if isinstance(obj, dict):
            return {k: MobilityService._clean_nans(v) for k, v in obj.items()}
        if isinstance(obj, (list, tuple)):
            return [MobilityService._clean_nans(x) for x in obj]
        if isinstance(obj, float) and (math.isnan(obj) or math.isinf(obj)):
            return None
        if isinstance(obj, (np.integer,)):
            return int(obj)
        if isinstance(obj, (np.floating,)):
            val = float(obj)
            return None if (math.isnan(val) or math.isinf(val)) else val
        return obj


# Singleton instance
mobility_service = MobilityService()
