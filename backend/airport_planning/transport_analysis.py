import networkx as nx
import osmnx as ox

def build_transport_graph(G, default_speed=50):
    """
    Prepares the transport graph for analysis.
    Can be used to add edge weights (time, distance) if not present.
    default_speed: km/h fallback if speed limit is missing.
    """
    # OSMnx already adds length. We might want to add travel time based on speed limits.
    G = ox.add_edge_speeds(G, fallback=default_speed) 
    G = ox.add_edge_travel_times(G)
    return G

def calculate_accessibility(G, center_point, max_time_min=60):
    """
    Calculates accessibility (isochrones) from a center point.
    center_point: (lat, lon) tuple
    """
    center_node = ox.distance.nearest_nodes(G, center_point[1], center_point[0])
    
    # Calculate shortest paths from center_node to all other nodes within max_time
    subgraph = nx.ego_graph(G, center_node, radius=max_time_min*60, distance='travel_time')
    
    return subgraph

def shortest_path_metrics(G, origin_coords, dest_coords):
    """
    Computes shortest path distance and time between two points.
    """
    orig_node = ox.distance.nearest_nodes(G, origin_coords[1], origin_coords[0])
    dest_node = ox.distance.nearest_nodes(G, dest_coords[1], dest_coords[0])
    
    try:
        distance = nx.shortest_path_length(G, orig_node, dest_node, weight='length')
        time = nx.shortest_path_length(G, orig_node, dest_node, weight='travel_time')
        return {"distance_m": distance, "time_s": time}
    except nx.NetworkXNoPath:
        return None
