import h3
import math

class H3Service:
    def __init__(self):
        # Scalar positions mapping to H3 resolutions
        self.SCALES = {
            'building': 12,      # ~9m (individual structures)
            'neighborhood': 11,  # ~25m (block/street analysis)
            'city': 8,           # ~460m (district-scale)
            'global': 5          # ~8km (regional/global)
        }
        self.RES_NEIGHBORHOOD = 11

    def get_res_from_scale(self, scale):
        """Returns resolution from scalar position name."""
        return self.SCALES.get(scale.lower(), self.RES_NEIGHBORHOOD)

    def get_cell(self, lat, lng, res=None):
        """Returns the H3 cell ID for a coordinate."""
        if res is None:
            res = self.RES_NEIGHBORHOOD
        return h3.latlng_to_cell(lat, lng, res)

    def get_neighbors(self, cell_id, k=1):
        """Returns neighboring cell IDs (k-ring)."""
        return list(h3.grid_disk(cell_id, k))

    def get_children(self, cell_id, res=None):
        """Returns the children of a cell at a finer resolution."""
        if res is None:
            res = h3.get_resolution(cell_id) + 1
        return list(h3.cell_to_children(cell_id, res))

    def get_parent(self, cell_id, res=None):
        """Returns the parent of a cell at a coarser resolution."""
        if res is None:
            res = h3.get_resolution(cell_id) - 1
        return h3.cell_to_parent(cell_id, res)

    def get_resolution(self, cell_id):
        """Returns the resolution of a given H3 cell."""
        return h3.get_resolution(cell_id)

    def compact_cells(self, cell_ids):
        """Compacts a list of cells into their largest possible parent cells."""
        return list(h3.compact_cells(cell_ids))

    def get_cell_boundary(self, cell_id):
        """Returns the lat/lng coordinates of the cell's vertices."""
        boundary = h3.cell_to_boundary(cell_id)
        # Convert to list of dicts for frontend consistency
        return [{"lat": lat, "lng": lng} for lat, lng in boundary]

    def get_cell_center(self, cell_id):
        """Returns the center lat/lng of a cell."""
        lat, lng = h3.cell_to_latlng(cell_id)
        return {"lat": lat, "lng": lng}

    def geojson_to_h3(self, polygon, res=None):
        """Fills a polygon with H3 cells."""
        if res is None:
            res = self.SCALES['neighborhood']
        
        # Handle various input formats
        if isinstance(polygon, dict) and 'coordinates' in polygon:
            # Standard GeoJSON
            coords = polygon['coordinates'][0] # Outer ring
            # GeoJSON is [lng, lat], H3 is [lat, lng]
            coords = [(p[1], p[0]) for p in coords]
        elif isinstance(polygon[0], dict):
            # List of {lat, lng}
            coords = [(p['lat'], p['lng']) for p in polygon]
        else:
            # Assume list of (lat, lng) or [lat, lng]
            coords = polygon
            
        h3_poly = h3.LatLngPoly(coords)
        return list(h3.polygon_to_cells(h3_poly, res))

    def smooth_bucket_data(self, points, res=None, k=1, decay=0.5):
        """
        Buckets points and propagates values to neighbors for a smoother heatmap.
        k: radius of propagation.
        decay: multiplier for each step away from center.
        """
        if res is None:
            res = self.SCALES['neighborhood']
            
        buckets = {}
        for p in points:
            center_cell = self.get_cell(p['lat'], p['lng'], res)
            
            # 1. Direct Hit
            if center_cell not in buckets:
                buckets[center_cell] = {"cell_id": center_cell, "value": 0, "count": 0}
            buckets[center_cell]["value"] += 1.0
            buckets[center_cell]["count"] += 1
            
            # 2. Propagate to Neighbors
            if k > 0:
                neighbors = self.get_neighbors(center_cell, k)
                for n_cell in neighbors:
                    if n_cell == center_cell: continue
                    if n_cell not in buckets:
                        buckets[n_cell] = {"cell_id": n_cell, "value": 0, "count": 0}
                    buckets[n_cell]["value"] += decay
        
        # Enrich results
        results = []
        for cell_id, data in buckets.items():
            results.append({
                "cell_id": cell_id,
                "value": round(data["value"], 2),
                "count": data["count"],
                "center": self.get_cell_center(cell_id),
                "boundary": self.get_cell_boundary(cell_id)
            })
        return results

    def bucket_data(self, points, res=None):
        """Buckets a list of points into H3 cells with counts."""
        if res is None:
            res = self.RES_NEIGHBORHOOD
            
        buckets = {}
        for p in points:
            cell = self.get_cell(p['lat'], p['lng'], res)
            if cell not in buckets:
                buckets[cell] = {
                    "cell_id": cell,
                    "count": 0,
                    "center": self.get_cell_center(cell),
                    "boundary": self.get_cell_boundary(cell)
                }
            buckets[cell]["count"] += 1
        
        return list(buckets.values())

h3_service = H3Service()
