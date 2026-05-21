
import math
import random
import uuid
from typing import List, Dict, Any, Optional
from typing import List, Dict, Any, Optional, Tuple
import numpy as np
from scipy.spatial import KDTree
from llm_service import llm_service

# Constants for Program Standards
PROGRAM_HEIGHTS = {
    'retail': 2,      # 2 voxels = 6m (assuming 3m grid)
    'commercial': 2,
    'office': 1.2,    # 1.2 -> will round to 2 in most cases or use specific logic
    'circ': 1,        # Circulation/Core
    'residential': 1
}

MIN_UNIT_AREA = 25.0 # m2. Minimum cluster size per unit.


class VoxelEngine:
    def __init__(self, site_polygon: List[Dict[str, float]], grid_size: int = 10, max_height: int = 20, target_far: float = 2.0, site_area: float = 2000.0):
        self.grid_size = grid_size # meters per voxel
        self.site_polygon = site_polygon
        
        # DYNAMIC HEIGHT CALCULATION
        # Estimate required height based on FAR and Coverage
        # If we cover 40% of site, Height = FAR / 0.4
        assumed_coverage = 0.45
        required_levels = math.ceil(target_far / assumed_coverage)
        self.max_height = max(10, min(60, required_levels + 5)) # Min 10, Max 60, + buffer
        
        self.bounds = self._calculate_bounds()
        
        # Dimensions
        self.cols = int((self.bounds['max_lng'] - self.bounds['min_lng']) * 111000 / self.grid_size) + 1
        self.rows = int((self.bounds['max_lat'] - self.bounds['min_lat']) * 111000 / self.grid_size) + 1
        
        # 3D Grids (rows, cols, height)
        self.occupancy = np.zeros((self.rows, self.cols, self.max_height), dtype=int) # 0=empty, 1=occupied
        self.program_map = {} # (r,c,h) -> program_id
        
        # Field Potentials (0.0 - 1.0)
        self.solar_field = np.ones((self.rows, self.cols, self.max_height)) 
        self.view_field = np.zeros((self.rows, self.cols, self.max_height))
        self.noise_field = np.zeros((self.rows, self.cols, self.max_height))
        self.access_field = np.zeros((self.rows, self.cols, self.max_height))
        self.zones = np.zeros((self.rows, self.cols), dtype=int) # 0=Default, 1..N=Parcels
        self.zone_access_scores = {} # zone_id -> avg_access_score
        
        self._initialize_static_fields()

    def _calculate_bounds(self):
        lats = [p['lat'] for p in self.site_polygon]
        lngs = [p['lng'] for p in self.site_polygon]
        return {'min_lat': min(lats), 'max_lat': max(lats), 'min_lng': min(lngs), 'max_lng': max(lngs)}
    
    def _initialize_static_fields(self):
        # 0. Polygon Masking (Ray Casting Algorithm)
        # Mark cells OUTSIDE the polygon as occupied/invalid
        for r in range(self.rows):
            for c in range(self.cols):
                # Convert grid to lat/lng
                d_lat = (r * self.grid_size) / 111000.0
                d_lng = (c * self.grid_size) / 111000.0
                pt_lat = self.bounds['min_lat'] + d_lat
                pt_lng = self.bounds['min_lng'] + d_lng
                
                if not self._is_point_in_polygon(pt_lat, pt_lng):
                     self.occupancy[r, c, :] = 1 # Mark entire column as occupied/invalid
                     continue

        # 1. Access Field (Gradient from bottom)
        for h in range(self.max_height):
            val = max(0, 1.0 - (h * 0.1))
            self.access_field[:, :, h] = val
            
        # 2. View Field (Simple distance from center bias - higher is better view typically at edge?)
        # Actually View usually implies Edge. Privacy implies Core.
        
        # 3. Privacy Field (Distance from Edge)
        # 0.0 = Public (Edge), 1.0 = Private (Center)
        # We compute distance transform from "outside".
        # Simplified: Distance from center inverted? No, distance from nearest boundary.
        # Cheap approximation: Manhatten distance to nearest boundary
        for r in range(self.rows):
            for c in range(self.cols):
                # Normalized distance to edge (0.0 to 1.0)
                # Max distance is approx half the min dimension
                dist_r = min(r, self.rows - 1 - r)
                dist_c = min(c, self.cols - 1 - c)
                min_dist = min(dist_r, dist_c)
                max_dist_possible = min(self.rows, self.cols) / 2
                
                privacy_val = min(1.0, min_dist / max(1, max_dist_possible))
                
                # Assign to all heights (though upper floors are naturally more private? Let's keep 2D for now)
                # But let's bias upper floors as slightly more private too
                for h in range(self.max_height):
                     self.view_field[r, c, h] = 1.0 - privacy_val # View is better at edges
                     # Privacy increases with height too
                     p_h_bonus = min(0.5, h * 0.05)
                     self.noise_field[r, c, h] = max(0, 1.0 - privacy_val) # Noise is high at edges


    def _is_point_in_polygon(self, lat, lng):
        """Ray casting algorithm for point in polygon"""
        inside = False
        j = len(self.site_polygon) - 1
        for i in range(len(self.site_polygon)):
            xi, yi = self.site_polygon[i]['lat'], self.site_polygon[i]['lng']
            xj, yj = self.site_polygon[j]['lat'], self.site_polygon[j]['lng']
            
            intersect = ((yi > lng) != (yj > lng)) and \
                (lat < (xj - xi) * (lng - yi) / (yj - yi) + xi)
            if intersect:
                inside = not inside
            j = i
        return inside

    def update_fields(self, placed_voxel: Tuple[int, int, int]):
        """Recalculate dynamic fields (Solar) after a voxel is placed."""
        pr, pc, ph = placed_voxel
        
        # Simple Raycast for Self-Shading (Approximation)
        shadow_vecs = [(-1, -1, -1), (-1, 0, -1), (0, -1, -1)] # (dr, dc, dh) casting DOWN/AWAY
        
        for dr, dc, dh in shadow_vecs:
            curr_r, curr_c, curr_h = pr, pc, ph
            decay = 0.8
            while 0 <= curr_r < self.rows and 0 <= curr_c < self.cols and 0 <= curr_h < self.max_height:
                self.solar_field[curr_r, curr_c, curr_h] *= decay
                curr_r += dr
                curr_c += dc
                curr_h += dh
                if (decay < 0.1): break

    def subdivide(self, seeds: List[Tuple[float, float]]):
        """
        Voronoi Subdivision based on Seed Points (Lat/Lng).
        Assigns each column (r, c) to the nearest seed index.
        """
        if not seeds: return
        
        # Convert grid centers to Lat/Lng points for query
        grid_points = []
        indices = []
        for r in range(self.rows):
            for c in range(self.cols):
                if self.occupancy[r, c, 0] == 0: # Only valid spots
                    d_lat = (r * self.grid_size) / 111000.0
                    d_lng = (c * self.grid_size) / 111000.0
                    pt_lat = self.bounds['min_lat'] + d_lat
                    pt_lng = self.bounds['min_lng'] + d_lng
                    grid_points.append([pt_lat, pt_lng])
                    indices.append((r, c))
        
        if not grid_points: return

        # Build KDTree for nearest neighbor search
        tree = KDTree(seeds)
        _, zone_ids = tree.query(grid_points)
        
        # Assign zones
        for (r, c), z_id in zip(indices, zone_ids):
             self.zones[r, c] = z_id
             
        # Calculate Access Score per Zone (for intelligent assignment)
        # Average access_field value at ground level for each zone
        for z in range(len(seeds)):
            pts_in_zone = [self.access_field[r, c, 0] for r, c in indices if self.zones[r, c] == z]
            self.zone_access_scores[z] = np.mean(pts_in_zone) if pts_in_zone else 0.0

        # Convert programs to Voxel Counts
        # area / (grid_size^2)
        voxel_area = self.grid_size * self.grid_size
        queue = []
        for p in programs:
            p_cat = p.get('category', '').lower()
            # Determine vertical multiplier for this program
            # e.g. Retail needs 2 voxels high to meet 4.5m-6m standard
            h_mult = 1
            for k, v in PROGRAM_HEIGHTS.items():
                if k in p_cat:
                    h_mult = int(np.ceil(v))
                    break
            
            count = max(1, int(p.get('area_m2', 100) / voxel_area))
            # We add "Units" to the queue. A unit is a bundle of voxels.
            # For simplicity, we process voxel by voxel but track 'unit_id'
            for _ in range(count):
                queue.append({**p, 'h_mult': h_mult})
        
        # Randomize queue to simulate organic growth
        random.shuffle(queue)
        
        placed_voxels = []
        
        # Seeds: Place initial seeds at Ground Level center
        center_r, center_c = self.rows // 2, self.cols // 2
        
        for p in queue:
            # Find best spot
            best_score = -float('inf')
            best_pos = None
            
            h_mult = p.get('h_mult', 1)
            
            # Required Zone for this program
            req_zone = zone_constraints.get(p.get('id')) if zone_constraints else None
            
            # Search space: Neighbors of existing voxels OR ground plane seeds if empty
            candidates = set()
            if not placed_voxels:
                # MULTI-SEEDING: Seed at Access Points (Road connections)
                # ... (Logic remains similar but we ensure Z=0 can support the H_MULT stack)
                if req_zone is not None:
                     zone_candidates = []
                     for r in range(self.rows):
                         for c in range(self.cols):
                             if self.zones[r, c] == req_zone and self.occupancy[r, c, 0] == 0:
                                 # Check if stack is possible
                                 is_clear = True
                                 for dh in range(h_mult):
                                     if dh >= self.max_height or self.occupancy[r, c, dh] == 1:
                                         is_clear = False; break
                                 if is_clear:
                                     zone_candidates.append((r, c, 0))
                     
                     if zone_candidates:
                         random.shuffle(zone_candidates)
                         for zc in zone_candidates[:5]: candidates.add(zc)
                else: 
                    # Legacy fallback...
                    for r in range(self.rows):
                        for c in range(self.cols):
                            if self.occupancy[r, c, 0] == 0 and self.access_field[r, c, 0] > 0.01:
                                candidates.add((r, c, 0))
                    if not candidates: candidates.add((center_r, center_c, 0))
            else:
                for vr, vc, vh in placed_voxels:
                    neighbors = [
                        (vr+1, vc, vh), (vr-1, vc, vh),
                        (vr, vc+1, vh), (vr, vc-1, vh),
                        (vr, vc, vh+1) # Grow Up
                    ]
                    if vh > 0: neighbors.append((vr, vc, vh-1))
                    
                    for nr, nc, nh in neighbors:
                        if 0 <= nr < self.rows and 0 <= nc < self.cols and 0 <= nh < self.max_height:
                            if self.occupancy[nr, nc, nh] == 0:
                                if req_zone is not None and self.zones[nr, nc] != req_zone:
                                    continue
                                
                                # HEIGHT STACK CHECK
                                # If we place here, can we fit the h_mult?
                                # We usually grow from the bottom of the stack to ensure support
                                is_clear = True
                                for dh in range(h_mult):
                                    if nh + dh >= self.max_height or self.occupancy[nr, nc, nh + dh] == 1:
                                        is_clear = False; break
                                if is_clear:
                                    candidates.add((nr, nc, nh))

            # Score candidates
            # ... (Scoring logic remains identical)
            
            # Score candidates
            w_sol = weights.get('solar', 0.5)
            w_view = weights.get('view', 0.5)
            w_acc = weights.get('access', 0.5)
            
            # Program specific bias
            p_cat = p.get('category', '').lower()
            p_name = p.get('name', '').lower()
            
            if 'green' in p_cat or 'park' in p_cat: w_sol += 0.5
            if 'core' in p_cat or 'lobby' in p_cat: w_acc += 0.5
            
            # PRIVACY PREFERENCE (Inferred)
            # Public: 0.0 preference (Loves edges)
            # Private: 1.0 preference (Loves core)
            target_privacy = 0.5 # Neutral
            if any(x in p_cat or x in p_name for x in ['retail', 'shop', 'public', 'lobby', 'entrance', 'commercial']):
                target_privacy = 0.0 # Public
            elif any(x in p_cat or x in p_name for x in ['residential', 'apartment', 'private', 'bedroom']):
                target_privacy = 0.8 # Private
            
            # Vertical Bias (Floor Awareness) - IMPLEMENTED HERE
            bias = p.get('vertical_bias', 'neutral')

            for cr, cc, ch in candidates:
                sol = self.solar_field[cr, cc, ch]
                view = self.view_field[cr, cc, ch]
                acc = self.access_field[cr, cc, ch]
                
                # Approximate privacy of this cell (using inverse of view/noise proxies we set earlier)
                # or we can store it properly. For now reusing noise_field as "Publicness" (1=Public, 0=Private)
                cell_publicness = self.noise_field[cr, cc, ch] 
                cell_privacy = 1.0 - cell_publicness
                
                # Privacy Match Score
                # 1.0 - distance between target and actual
                privacy_match = 1.0 - abs(target_privacy - cell_privacy)
                
                # COMPACTNESS / CONNECTIVITY BONUS
                # Count occupied neighbors
                neighbor_count = 0
                check_n = [
                    (cr+1, cc, ch), (cr-1, cc, ch),
                    (cr, cc+1, ch), (cr, cc-1, ch),
                    (cr, cc, ch-1), (cr, cc, ch+1)
                ]
                for n_r, n_c, n_h in check_n:
                    if 0 <= n_r < self.rows and 0 <= n_c < self.cols and 0 <= n_h < self.max_height:
                         if self.occupancy[n_r, n_c, n_h] == 1:
                             neighbor_count += 1
                
                # Bonus: +0.2 per neighbor to encourage clustering (avoiding disconnected dust)
                compactness_bonus = neighbor_count * 0.3 
                
                # ZONE ENFORCEMENT (Hard Constraint via Score)
                if req_zone is not None and self.zones[cr, cc] != req_zone:
                    score = -9999.0
                else:
                    score = (sol * w_sol) + (view * w_view) + (acc * w_acc) + (privacy_match * 1.5) + compactness_bonus

                
                # Apply Vertical Bias logic
                if bias == 'bottom':
                     # Strong preference for lower floors (0-2)
                     if ch <= 2: score += 2.0
                     else: score -= (ch * 0.2)
                elif bias == 'top':
                     # Preference for higher floors
                     score += (ch * 0.2)
                elif bias == 'middle':
                     # Penalize very bottom and very top
                     if ch < 2 or ch > (self.max_height - 3): score -= 1.0
                else:
                    # Default Height penalty (Gravity) - INCREASED to prevent floating
                    score -= (ch * 0.15) 
                
                # GLOBAL GRAVITY: Always slightly penalize height to ensure solid base
                score -= ch * 0.05
                
                # HARD CONNECTIVITY: Mandatory structural support
                # If NOT at ground, there MUST be a voxel below.
                # EXCEPTION: If we are zoning, we might start fresh in a new zone?
                # Actually, 'candidates' generation handles the connectivity. 
                # If it's in candidates, it's either ground or neighbor.
                # But we must check *vertical support* specifically for gravity.
                if ch > 0:
                     if self.occupancy[cr, cc, ch-1] == 1:
                         score += 5.0 # Massive bonus for continuity
                     else:
                         # If no neighbor below, it's a cantilever.
                         # Only allow if we have side neighbors?
                         # For simple massing, penalize heavily to avoid floating bits.
                         score -= 15.0 
                
                # CORE BIAS: Explicit vertical stacking
                if bias == 'core':
                    # If we are the first voxel, prefer center/access at ground
                    if not any(v[3] == p.get('id') for v in placed_voxels):
                         score += (1.0 - acc) * 2.0 # Prefer quiet core spot? Or access? 
                         # Usually cores are central.
                    else:
                         # If there is a core voxel below us, MEGA BONUS
                         if any(v[0] == cr and v[1] == cc and v[2] == ch-1 and self.program_map.get((v[0],v[1],v[2])) == p.get('id') for v in placed_voxels):
                             score += 20.0 # Force verticality
                
                if score > best_score:
                    best_score = score
                    best_pos = (cr, cc, ch)
            
            if best_pos:
                # Place the STACK
                for dh in range(h_mult):
                    stack_pos = (best_pos[0], best_pos[1], best_pos[2] + dh)
                    self.occupancy[stack_pos] = 1
                    self.program_map[stack_pos] = p.get('id')
                    placed_voxels.append((stack_pos[0], stack_pos[1], stack_pos[2], p.get('id')))
                    self.update_fields(stack_pos) 

        return self.program_map


class GeometricOperator:
    """
    Field-Driven Geometric Manipulation Engine.
    Performs post-growth Boolean operations based on environmental triggers.
    """
    def __init__(self, engine: VoxelEngine, program_map: Dict[Tuple[int,int,int], str]):
        self.engine = engine
        self.grid = engine.occupancy
        self.program_map = program_map
        self.log = []

    def log_op(self, operation: str, trigger: str, reason: str):
        self.log.append({
            "operation": operation,
            "trigger": trigger,
            "reason": reason,
            "timestamp": "post-growth"
        })

    def clip(self, plane_eqn: str = "south_diagonal"):
        """
        Planar Boolean Difference (Chamfer).
        Removes voxels above a defined plane.
        """
        # Define Plane: normal (nx, ny, nz) and distance d
        # Plane Eq: nx*x + ny*y + nz*z + d = 0
        nx, ny, nz, d = 0, 0, 1, 0
        
        if plane_eqn == "south_diagonal":
            # Slope down towards South (assuming South is -Y in grid?)
            # Let's say South is Row 0
            # Plane: z < 0.5*r + 5
            for r in range(self.engine.rows):
                for c in range(self.engine.cols):
                    # Cutoff height increases as we go North (higher R)
                    cutoff = int(0.5 * r + 3) 
                    for h in range(self.engine.max_height):
                        if h > cutoff and self.grid[r, c, h] == 1:
                            if self.program_map.get((r,c,h)) != 'structural_core': # Don't clip core
                                self.grid[r, c, h] = 0
                                if (r, c, h) in self.program_map: del self.program_map[(r, c, h)]
        
        self.log_op("Clip", "Solar/View Plane", f"Applied {plane_eqn} cut")

    def perforate(self, porosity: float = 0.2):
        """
        Wind Tunnels / Porosity.
        Removes horizontal bands or random pockets to allow flow.
        """
        # Create E-W channels every 4th floor
        for h in range(4, self.engine.max_height, 4):
            # Create a channel through the middle rows
            start_r = self.engine.rows // 3
            end_r = (self.engine.rows * 2) // 3
            
            for r in range(start_r, end_r):
                for c in range(self.engine.cols):
                     # Random chance to erode if not core
                     if self.grid[r, c, h] == 1 and random.random() < porosity:
                         pid = self.program_map.get((r, c, h))
                         if pid != 'structural_core':
                             self.grid[r, c, h] = 0
                             if (r, c, h) in self.program_map: del self.program_map[(r, c, h)]
                             
        self.log_op("Perforate", "High Wind Pressure", "Created porosity channels")

    def erode(self, field_map: np.ndarray, threshold: float = 0.7):
        """
        Edge Softening.
        Removes voxels where specific field is too intense (e.g. Noise)
        """
        count = 0
        for r in range(self.engine.rows):
            for c in range(self.engine.cols):
                for h in range(self.engine.max_height):
                    if self.grid[r, c, h] == 1:
                        val = field_map[r, c, h]
                        if val > threshold:
                            pid = self.program_map.get((r, c, h))
                            if pid != 'structural_core': 
                                self.grid[r, c, h] = 0
                                if (r, c, h) in self.program_map: del self.program_map[(r, c, h)]
                                count += 1
        
        if count > 0:
            self.log_op("Erode", f"Field > {threshold}", f"Removed {count} voxels")

    def carve_pocket(self, target_depth: int = 12):
        """
        Light Wells / Atriums.
        Removes internal voxels far from facade.
        """
        # Distance Transform manually
        # Simple Manhattan distance to nearest empty space (approx)
        # Actually easier: Check distance to Polygon Edge
        centers = []
        for r in range(self.engine.rows):
            for c in range(self.engine.cols):
                 # Approximate distance to boundary
                 dist_r = min(r, self.engine.rows - 1 - r)
                 dist_c = min(c, self.engine.cols - 1 - c)
                 # 1 unit = 10m (grid_size)
                 dist_m = min(dist_r, dist_c) * self.engine.grid_size
                 
                 if dist_m > target_depth:
                     for h in range(self.engine.max_height):
                         if self.grid[r, c, h] == 1:
                             pid = self.program_map.get((r,c,h))
                             if pid != 'structural_core':
                                 self.grid[r, c, h] = 0 # Void out
                                 # Optionally replace with 'void' program instead of deletion?
                                 # For now, deletion to create true void.
                                 # Better: Replace with 'ghost' block?
                                 # self.program_map[(r,c,h)] = 'void_atrium' # Let's try this later
                                 if (r, c, h) in self.program_map: del self.program_map[(r, c, h)]
        
        self.log_op("Carve Pocket", f"Depth > {target_depth}m", "Internal Light Well")

    def terrace(self, step_freq: int = 2):
        """
        Stepped Terracing on South Face.
        """
        # Step back every N floors starting from South
        for h in range(1, self.engine.max_height):
            if h % step_freq == 0:
                # Calculate setback
                setback = (h // step_freq) 
                
                # Erode 'setback' number of rows from South (r=0)
                for r in range(setback):
                    if r < self.engine.rows:
                        for c in range(self.engine.cols):
                            if self.grid[r, c, h] == 1:
                                pid = self.program_map.get((r, c, h))
                                if pid != 'structural_core':
                                    self.grid[r, c, h] = 0
                                    if (r, c, h) in self.program_map: del self.program_map[(r, c, h)]

        self.log_op("Terrace", "Visual Scale", f"Stepped every {step_freq} floors")


class MassingService:
    def __init__(self):
        pass

    def generate_options(self, site_context: Dict[str, Any], program_data: Dict[str, Any], optimization_weights: Dict[str, float] = None, image_data: Optional[str] = None) -> List[Dict[str, Any]]:
        """
        Generates 3 distinct massing options based on site context and multi-objective optimization.
        """
        
        # 1. Parse Context
        lat = site_context.get('lat', 0)
        # Determine hemisphere
        is_northern = lat >= 0
        is_tropics = abs(lat) < 23.5
        
        wind_dir = site_context.get('wind_direction', 0) # Degrees from North
        
        
        # 0.5. Real Noise Logic (Distance to Road)
        # Assuming 'polygon' is list of points, and 'roads' are available in context or we infer from 'noisy_edges' mock
        noisy_edges = site_context.get('noisy_edges', [])
        has_noise = len(noisy_edges) > 0
        
        # TRIGGER FIELD-BASED GENERATION IF WEIGHTS PROVIDED (Bypass Legacy Archetypes)
        use_field_mode = optimization_weights is not None or program_data.get('use_field_engine')
        
        if use_field_mode:
            print("[Massing Service] Pure Field Mode Active - Bypassing Archetypes")
            
            # 1. AI Tuning (Optional but good for narrative)
            # Use provided weights or defaults
            base_weights = optimization_weights if optimization_weights else {'solar': 0.5, 'view': 0.5}
            
            field_analysis = llm_service.analyze_field_rules(site_context, program_data, base_weights)
            tuned_weights = field_analysis.get('tuned_weights', base_weights)
            narrative = field_analysis.get('narrative', 'Form generated by field potentials.')
            strat_name = field_analysis.get('strategy_name', 'Field Aggregation')
            
            # 2. Run Voxel Engine with Tuned Weights
            # Ensure site_context has 'polygon' or fallback to box
            poly = site_context.get('polygon', [
                {'lat': lat-0.001, 'lng': -0.001}, {'lat': lat+0.001, 'lng': -0.001},
                {'lat': lat+0.001, 'lng': 0.001}, {'lat': lat-0.001, 'lng': 0.001}
            ])
            
            # Auto-Scale Grid Size based on Site Area
            site_area = site_context.get('area', 5000)
            grid_size = 5
            if site_area > 20000: grid_size = 10
            if site_area < 2000: grid_size = 3
            
            # Prepare Programs & SCALE THEM
            raw_programs = program_data.get('spaces', [{'id': 'generic', 'area_m2': 5000, 'category': 'General'}])
            
            # Calculate Target GFA (FAR based)
            target_far = program_data.get('target_far', 3.0) 
            target_gfa = site_area * target_far
            
            engine = VoxelEngine(poly, grid_size=grid_size, target_far=target_far, site_area=site_area)
            
            # Current Total Program Area
            current_total = sum(p.get('area_m2', 100) * p.get('count', 1) for p in raw_programs)
            
            # Scaling Factor
            scale_factor = target_gfa / max(1, current_total)
            
            scaled_programs = []
            for p in raw_programs:
                # Create a scaled copy
                new_area = p.get('area_m2', 100) * scale_factor
                
                # INFER VERTICAL BIAS from Name/Category
                name_lower = p.get('name', '').lower()
                cat_lower = p.get('category', '').lower()
                
                v_bias = 'neutral'
                if any(x in name_lower or x in cat_lower for x in ['lobby', 'retail', 'entrance', 'shop', 'market', 'ground']):
                    v_bias = 'bottom'
                elif any(x in name_lower or x in cat_lower for x in ['sky', 'penthouse', 'roof', 'observatory']):
                    v_bias = 'top'
                
                count = p.get('count', 1)
                for _ in range(count):
                    scaled_programs.append({
                        **p,
                        'area_m2': new_area,
                        'vertical_bias': v_bias
                    })
            
            # 2.5 INJECT STRUCTURAL CORE (Circulation)
            core_area = target_gfa * 0.12 # ~12% for core
            # Don't add core to scaled_programs yet, handle it per zone?
            # Or just let core flow? For multi-building, we need multiple cores.
            # Lets add a core for EACH non-trivial category if we are zoning.
            
            # ZONING LOGIC
            # Extract access points from site_context or generate mock ones from corners
            access_pts = []
            if 'road_access_points' in site_context:
                access_pts = [[p['lat'], p['lng']] for p in site_context['road_access_points']]
            elif 'noisy_edges' in site_context:
                # Mock access at noisy edge midpoints
                # For now just use polygon vertices sample
                access_pts = [[p['lat'], p['lng']] for p in poly]
                # Downsample to 2-3 points for distinct zones
                if len(access_pts) > 3: access_pts = access_pts[::max(1, len(access_pts)//3)]
            
            # Subdivide!
            engine.subdivide(access_pts)
            
            # Program Clustering
            # Group by Category: e.g. 'Residential', 'Office', 'Retail'
            from collections import defaultdict
            cat_groups = defaultdict(list)
            for p in scaled_programs:
                cat = p.get('category', 'General')
                cat_groups[cat].append(p)
            
            # Assign Categories to Zones based on Access Score
            # Sort zones by access score (High -> Low)
            sorted_zones = sorted(engine.zone_access_scores.keys(), key=lambda z: engine.zone_access_scores[z], reverse=True)
            
            # Sort categories by Publicness (Retail > Office > Residential)
            # We need a priority list
            cat_priority = ['Retail', 'Commercial', 'Office', 'Hospitality', 'Education', 'Residential', 'Private']
            sorted_cats = sorted(cat_groups.keys(), key=lambda c: next((i for i, x in enumerate(cat_priority) if x in c), 99))
            
            zone_constraints = {} # program_id -> zone_id
            
            # Round robin assignment? or dedicated?
            # User wants "programs for only one type" in a zone.
            # So unique mapping: Zone 0 = Retail, Zone 1 = Office...
            
            for i, cat in enumerate(sorted_cats):
                if i < len(sorted_zones):
                    target_zone = sorted_zones[i]
                    # Assign all programs in this cat to this zone
                    for prog in cat_groups[cat]:
                        zone_constraints[prog['id']] = target_zone
                        
                    # Add a Core for this zone
                    zone_core = {
                        'id': f'core_zone_{target_zone}',
                        'name': 'Vertical Core',
                        'category': 'Circulation',
                        'color': '#ef4444',
                        'area_m2': sum(p['area_m2'] for p in cat_groups[cat]) * 0.15, # 15% of zone area
                        'vertical_bias': 'core'
                    }
                    scaled_programs.append(zone_core)
                    zone_constraints[zone_core['id']] = target_zone
            
            # Grow with Constraints!
            program_map = engine.grow(scaled_programs, tuned_weights, zone_constraints)
            
            # --- 3. FIELD-DRIVEN GEOMETRIC OPERATIONS (The Sculptor) ---
            sculptor = GeometricOperator(engine, program_map)
            
            # A. Solar Check -> Clip
            # Calculate avg solar shadow impact (mock field check)
            avg_solar_exposure = np.mean(engine.solar_field)
            if avg_solar_exposure < 0.4:
                sculptor.clip(plane_eqn="south_diagonal")
            
            # B. Wind Check -> Perforate
            # If wind weight was high or wind direction specific
            if tuned_weights.get('wind', 0.5) > 0.7:
                sculptor.perforate(porosity=0.3)
                
            # C. Noise Check -> Erode
            # Check edge noise field
            if np.max(engine.noise_field) > 0.8:
                 sculptor.erode(engine.noise_field, threshold=0.85)

            # D. Deep Plan Check -> Carve Pocket
            # If site is large/deep
            if site_area > 8000:
                sculptor.carve_pocket(target_depth=15)
                
            # E. Scale Check -> Terrace
            # If mid-rise
            if engine.max_height < 15 and engine.max_height > 5:
                sculptor.terrace(step_freq=2)

            # Update program map from sculptor
            engine.program_map = sculptor.program_map
            engine.occupancy = sculptor.grid # Should refer to same obj but just in case
            
            # --- END OPERATIONS ---
            
            # Convert Voxel Map to Massing Blocks (NO MERGING - Individual Units)
            blocks = []
            
            for r in range(engine.rows):
                for c in range(engine.cols):
                    for h in range(engine.max_height):
                        if engine.occupancy[r, c, h] == 1:
                            prog_id = engine.program_map.get((r, c, h))
                            
                            # Create individual unit block
                            d_lat = (r * engine.grid_size) / 111000.0
                            d_lng = (c * engine.grid_size) / 111000.0
                            base_lat = engine.bounds['min_lat'] + d_lat
                            base_lng = engine.bounds['min_lng'] + d_lng
                            w_deg = (engine.grid_size) / 111000.0
                            
                            # Find color
                            color = '#cccccc'
                            prog_name = 'Generic Space'
                            
                            # Check core
                            if prog_id == 'structural_core':
                                color = '#ef4444'
                                prog_name = 'Stairwell/Elevator Core'
                            else:
                                for p in raw_programs:
                                    if p['id'] == prog_id:
                                        color = p.get('color', '#cccccc')
                                        prog_name = p.get('name', 'Unit')
                                        break
                            
                            # GHOST DETECTION
                            name_lower = prog_name.lower()
                            is_ghost = any(x in name_lower for x in ['plaza', 'atrium', 'void', 'public space'])
                            
                            blocks.append({
                                "id": f"vox_{r}_{c}_{h}",
                                "type": "void" if is_ghost else "unit",
                                "classification": "unit",
                                "height": 3.8, # Slightly shorter than levels to show gaps/units
                                "elevation": h * 4.0 + 0.1, 
                                "color": color,
                                "points": [
                                    {'lat': base_lat + 0.00001, 'lng': base_lng + 0.00001},
                                    {'lat': base_lat + w_deg - 0.00001, 'lng': base_lng + 0.00001},
                                    {'lat': base_lat + w_deg - 0.00001, 'lng': base_lng + w_deg - 0.00001},
                                    {'lat': base_lat + 0.00001, 'lng': base_lng + w_deg - 0.00001}
                                ],
                                "programName": prog_name,
                                "opacity": 0.15 if is_ghost else 0.85,
                                "ghost": is_ghost
                            })
            
            return [{
                'id': 'field_generated',
                'name': strat_name,
                'description': narrative,
                'blocks': blocks,
                'scores': {'solar': int(tuned_weights.get('solar',0.5)*100), 'overall': 90},
                'parameters': tuned_weights,
                'operations_log': sculptor.log
            }]
        # 1. LLM Reasoning Step - Now getting N dynamic strategies
        llm_result = llm_service.analyze_strategies(site_context, program_data, image_data=image_data)
        ai_strategies = llm_result.get('strategies', [])
        
        options = []
        
        for ai_strat in ai_strategies:
            base_type = ai_strat.get('archetype', 'tower')
            
            # 2. Score this dynamic strategy
            score_data = self._score_strategy(base_type, ai_strat, site_context, is_northern, is_tropics, program_data.get('category',''), has_noise)
            
            # Apply AI Bias
            bias = ai_strat.get('weights', {}).get('overall_bias', 0) 
            score_data['overall'] = min(100, score_data.get('overall', 75) + int(bias))
            
            # Construct the option object
            option = {
                'id': str(uuid.uuid4()),
                'strategyId': ai_strat.get('id', 'dynamic_strategy'),
                'strategy': ai_strat, # Full grammar passed to frontend massingGenerator.ts
                'name': ai_strat.get('name', 'AI Generated Strategy'),
                'description': ai_strat.get('description', ''),
                'scores': score_data,
                'ai_reasoning': ai_strat.get('thought_process', []),
                'recommended_typology': llm_result.get('typology_recommendation'),
                'typology_reasoning': llm_result.get('typology_reasoning'),
                'program_adjustments': ai_strat.get('program_adjustments', []),
                'preview_image': 'placeholder_iso.png',
                'parameters': {
                    'orientation': ai_strat.get('weights', {}).get('orientation_weight', self._get_optimal_orientation(base_type, wind_dir, is_northern)),
                    'massing_type': base_type,
                    'coverage': ai_strat.get('weights', {}).get('coverage_target', 0.4),
                    'constraints': ai_strat.get('constraints', {})
                }
            }
            options.append(option)
            
        # TRIGGER FIELD-BASED GENERATION IF WEIGHTS PROVIDED
        # (Legacy fallback removed as it is now handled at top)
        return options

    def _score_strategy(self, strategy_type: str, ai_strategy: Dict[str, Any], context: Dict[str, Any], is_northern: bool, is_tropics: bool, building_cat: str, has_noise: bool) -> Dict[str, int]:
        """
        Scoring system that listens to DeepSeek constraints (Logic Gates) and Priorities.
        """
        # Base scores
        scores = {'solar': 50, 'wind': 50, 'noise': 50, 'access': 50}
        
        # 1. Parse DeepSeek Constraints & Weights
        constraints = ai_strategy.get('constraints', {})
        ai_weights = ai_strategy.get('weights', {})
        operations = ai_strategy.get('operations', [])
        
        building_cat = building_cat.lower()
        is_sensitive = any(x in building_cat for x in ['hospital', 'residential', 'school', 'hotel'])

        # --- Base Heuristics (as fallback foundation) ---
        # We now rely more on the AI's provided weights, but keep reasonable defaults
        # if the AI didn't provide specific geometric traits.
        
        # Default Baseline
        scores['solar'] = 70
        scores['wind'] = 70
        scores['noise'] = 70
        
        # --- LOGIC GATES (AI Overrides) ---
        
        # Gate 1: Noise Criticality
        # If AI explicitly requested high noise buffering, we penalize open forms heavily
        # and boost closed forms even more.
        if constraints.get('noise_buffering') == 'high' or constraints.get('noise_buffering') == 'critical':
            if has_noise:
                # Double the stakes
                if scores['noise'] < 60: scores['noise'] -= 20 # Penalize failed buffer
                else: scores['noise'] += 10 # Reward good buffer
        
        # Gate 2: Public Access (Operation Check)
        # If the AI strategy includes 'lift' (pilotis), it intends ground activation.
        # Verify if 'lift' is in operations
        has_lift = any(op.get('type') == 'lift' for op in operations)
        if has_lift:
            scores['access'] = 95 # Direct AI intervention: "I lifted it, so access is good"
            
        # Gate 3: Orientation Match
        # If Solar Priority is set, check if rotation matches optimal
        if constraints.get('solar_priority'):
            # This is a bit complex without full geometry engine, but we apply a heuristic bonus
            # assuming the AI rotated it correctly as per its own field 'parameters.rotation'
            scores['solar'] += 10

        # --- Weighted Final Calculation ---
        # Instead of flat average, we use the AI's weightings
        
        # Normalize AI weights (default to 0.5 if missing)
        w_solar = ai_weights.get('orientation_weight', 0.5)
        w_green = ai_weights.get('green_ratio_target', 0.5) # Proxy for Access/Quality
        w_cover = ai_weights.get('coverage_target', 0.5)     # Proxy for Density/Efficiency (not mapped to access directly but relevant)
        
        # Use simple map if AI uses custom keys, or generic 1.0
        w_s = w_solar
        w_w = 0.5
        w_n = 0.5 
        w_a = w_green # Green often correlates with open/access quality
        
        # Adjust weights if critical constraints exist
        if has_noise: w_n = 1.0 
        if is_tropics: w_s = 1.0 # Sun control key
        
        total_w = w_s + w_w + w_n + w_a
        overall = (
            (scores['solar'] * w_s) + 
            (scores['wind'] * w_w) + 
            (scores['noise'] * w_n) + 
            (scores['access'] * w_a)
        ) / max(total_w, 0.1)
        
        scores['overall'] = min(100, int(overall))
        
        return scores

    def _generate_narrative(self, name: str, scores: Dict[str, int], is_northern: bool) -> str:
        """
        Template-based narrative generation (mocking LLM).
        """
        best_feature = max(scores, key=scores.get)
        
        narratives = [
            f"The {name} strategy was selected to maximize {best_feature} performance.",
            f"Optimized for {best_feature}, this layout responds to the site conditions.",
            f"Prioritizing {best_feature}, this form mitigates environmental stressors."
        ]
        
        base = random.choice(narratives)
        
        if scores['solar'] > 80:
            direction = "South" if is_northern else "North"
            base += f" Solar steps are oriented {direction} to capture peak daily light."
            
        if scores['noise'] > 80:
            base += " The enclosed massing creates a quiet acoustic shadow for the inner gardens."
            
        return base

    def _get_optimal_orientation(self, strategy_type: str, wind_dir: float, is_northern: bool) -> float:
        """
        Returns degrees rotation (0-360) for the building.
        """
        # Solar priority usually implies facing Equator (South in North, North in South)
        solar_target = 180 if is_northern else 0
        
        if strategy_type == 'wings':
            # Align with or perp to wind? Usually wings capture breeze.
            # Let's say align main axis perpendicular to wind to catch it, or parallel to channel?
            # Assuming perpendicular for cross-ventilation.
            return (wind_dir + 90) % 360
            
        # Default to solar
        return solar_target

massing_service = MassingService()
