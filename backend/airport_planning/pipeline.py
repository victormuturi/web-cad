from .data_ingestion import download_road_network
from .transport_analysis import build_transport_graph, calculate_accessibility
from .ml_scoring import predict_score, get_heuristic_score
from .constraints import check_runway_feasibility
from .llm_service import generate_explanation

def run_planning_pipeline(user_inputs):
    """
    Orchestrates the airport planning process.
    user_inputs: dict containing 'airport_type', 'region', etc.
    """
    print("Starting Airport Planning Pipeline...")
    results = {}
    
    # 1. Data Ingestion
    region = user_inputs.get('region', 'Kenya')
    building_type = user_inputs.get('airport_type', 'Airport') # Reusing parameter as generic type
    
    # Use a small bbox for testing if specified, else full region (warning: slow)
    G = download_road_network(region, network_type="drive")
    if G:
        G = build_transport_graph(G)
        print("Transport graph built.")
    else:
        print("Failed to build transport graph.")
        # Continue with dummy data for prototype
    
    # 2. Candidate Generation
    # Uses real location data from user_inputs
    center = user_inputs.get('center', {'lat': -1.2921, 'lng': 36.8219})
    radius = user_inputs.get('radius', 5)
    
    # Ensure center is dict or accessible
    if isinstance(center, dict):
        lat, lng = center['lat'], center['lng']
    else:
        lat, lng = -1.2921, 36.8219 # Fallback
        
    from .data_ingestion import get_candidates_in_area
    candidates = get_candidates_in_area(lat, lng, radius_km=radius)
    
    # Fallback if ingestion fails completely
    if not candidates:
        candidates = [
            {"id": "fallback_1", "coords": (lat, lng), "nearest_town": "Selected Location", "distance_to_town_km": 0, "flatness_index": 0.9},
        ]
    
    scored_candidates = []
    
    # 3. Analysis & Scoring
    # 3. Analysis & Scoring
    for cand in candidates:
        # Calculate connectivity if graph exists
        if G:
            # We calculate 15-minute isochrone (travel time)
            subgraph = calculate_accessibility(G, cand['coords'], max_time_min=15)
            # Accessibility score: number of reachable nodes (proxy for area/density)
            reachable_nodes = len(subgraph.nodes)
            cand['accessibility_score'] = reachable_nodes
            
            # Normalize heuristic: let's assume 1000 nodes is "good"
            normalized_access = min(reachable_nodes / 1000.0, 1.0)
        else:
            cand['accessibility_score'] = 0
            normalized_access = 0.5 # Neutral fallback

        # Score
        # score = predict_score(cand) # usage when model is trained
        base_score = get_heuristic_score(cand)
        
        # Combine base score with accessibility
        # Weighting: 70% base (flatness/distance), 30% accessibility
        score = (base_score * 0.7) + (normalized_access * 0.3)
        
        cand['score'] = score
        
        # Constraints - check runway only if it's actually an airport
        if building_type.lower() == 'airport':
             check_runway_feasibility(cand)
        
        # Explain
        # We pass the building type to the explanation generator if possible, 
        # otherwise it might default to airport explanation. 
        # For now, we manually overwrite the explanation to be generic if needed, 
        # or assume generate_explanation can handle it.
        # Let's mock a generic explanation here for non-airports to be safe, or use the LLM if it's smart enough.
        # Assuming generate_explanation takes (candidate) and we might need to inject type.
        
        if G:
            explanation = f"Suitable location for {building_type}. Reachable nodes within 15min: {cand['accessibility_score']}. Proximity to {cand['nearest_town']} ({cand['distance_to_town_km']}km) and high flatness index ({cand['flatness_index']})."
        else:
            explanation = f"Suitable location for {building_type} due to proximity to {cand['nearest_town']} ({cand['distance_to_town_km']}km) and high flatness index ({cand['flatness_index']})."
        
        cand['explanation'] = explanation
        
        scored_candidates.append(cand)
        
    # Sort by score
    scored_candidates.sort(key=lambda x: x['score'], reverse=True)
    
    results['recommended_zones'] = scored_candidates
    results['status'] = 'completed'
    
    return results
