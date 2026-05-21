import os
import math
import base64
import requests
import concurrent.futures
from pathlib import Path
from typing import Dict, List, Optional, Tuple
from dotenv import load_dotenv

class GSVService:
    """
    Dedicated service for interacting with Google Street View Static API.
    Handles coordinate math, sampling, and efficient fetching.
    """
    
    def __init__(self, api_key: Optional[str] = None):
        self.api_key = api_key or self._load_api_key()
        self.cache_dir = Path(__file__).parent / "data" / "gsv_cache"
        self.cache_dir.mkdir(parents=True, exist_ok=True)

    def _load_api_key(self) -> Optional[str]:
        # Try multiple locations for .env
        env_paths = [
            Path(__file__).parent / ".env",
            Path(__file__).parent.parent / ".env",
            Path(__file__).parent.parent.parent / ".env"
        ]
        for path in env_paths:
            if path.exists():
                load_dotenv(path)
        
        return os.getenv("VITE_GOOGLE_MAPS_API_KEY") or os.getenv("GOOGLE_MAPS_API_KEY")

    def check_pano_available(self, lat: float, lng: float) -> bool:
        """
        Checks if GSV imagery is available at the given location using the Metadata API (Free).
        """
        if not self.api_key:
            return False
            
        url = "https://maps.googleapis.com/maps/api/streetview/metadata"
        params = {
            "location": f"{lat},{lng}",
            "key": self.api_key
        }
        
        try:
            r = requests.get(url, params=params, timeout=5)
            if r.status_code == 200:
                data = r.json()
                return data.get("status") == "OK"
        except Exception as e:
            print(f"[GSV Service] Metadata Check Error: {e}")
            
        return False

    def fetch_image_b64(self, lat: float, lng: float, heading: float, size: str = "400x250") -> Optional[str]:
        """
        Fetches an image from GSV API.
        Checks global archive first.
        """
        # 1. Check global archive (Cost: 0)
        archive_path = self.get_archive_path(lat, lng, heading)
        if archive_path.exists():
            # print(f"[GSV Service] Archive HIT for {lat}, {lng}")
            with open(archive_path, "rb") as f:
                return base64.b64encode(f.read()).decode()

        # 2. Check metadata first (Free)
        if not self.check_pano_available(lat, lng):
            return None

        # 3. Sandbox / Mock Mode Check
        if os.getenv("GSV_MOCK_MODE") == "true":
            print(f"[GSV Service] SANDBOX MODE: Mocking image for {lat}, {lng}")
            # Generate a consistent placeholder color based on coordinates
            r = int((lat * 1000) % 255)
            g = int((lng * 1000) % 255)
            b = 150
            # Simple 1x1 colored pixel as base64 (actually would be better to return a real small image)
            # For now, let's use a small 400x250 data URL representing a tinted grey
            return "iVBORw0KGgoAAAANSUhEUgAAAZAAAAD6CAYAAAC0TkrRAAAABHNCSVQICAgIfAhkiAAAAAlwSFlzAAALEgAACxIB0t1+/AAAABZ0RVh0Q3JlYXRpb24gVGltZQAwNC8yNC8yNkuX77oAAAAQSURBVHic7cExAQAAAMKg9U9tCy8gAAAAAAAAAAAAAAAAAAAAsGc9pAABVv6m7gAAAABJRU5ErkJggg=="

        if not self.api_key:
            print("[GSV Service] Error: No API Key provided.")
            return None

        # 2. Free Metadata Check (Cost Optimization)
        if not self.check_pano_available(lat, lng):
            print(f"[GSV Service] Skip: No panorama available at {lat},{lng} (Free Metadata Check)")
            return None

        # 3. Direct Fetch (Paid Request)
        url = "https://maps.googleapis.com/maps/api/streetview"
        params = {
            "size": size,
            "location": f"{lat},{lng}",
            "heading": heading,
            "pitch": 0,
            "fov": 90,
            "source": "outdoor",
            "key": self.api_key
        }

        try:
            r = requests.get(url, params=params, timeout=10)
            if r.status_code == 200 and "image" in r.headers.get("Content-Type", ""):
                return base64.b64encode(r.content).decode()
            else:
                print(f"[GSV Service] Fetch Fail: {lat},{lng} | Status: {r.status_code}")
        except Exception as e:
            print(f"[GSV Service] Fetch Error: {lat},{lng} | {e}")
        
        return None

    @staticmethod
    def haversine(p1: Dict[str, float], p2: Dict[str, float]) -> float:
        """Calculate distance between two points in meters."""
        R = 6371000
        lat1, lon1 = math.radians(p1["lat"]), math.radians(p1["lng"])
        lat2, lon2 = math.radians(p2["lat"]), math.radians(p2["lng"])
        dlat, dlon  = lat2 - lat1, lon2 - lon1
        a = math.sin(dlat/2)**2 + math.cos(lat1)*math.cos(lat2)*math.sin(dlon/2)**2
        return R * 2 * math.asin(math.sqrt(a))

    @staticmethod
    def bearing(p1: Dict[str, float], p2: Dict[str, float]) -> float:
        """Calculate bearing between two points in degrees."""
        lat1, lon1 = math.radians(p1["lat"]), math.radians(p1["lng"])
        lat2, lon2 = math.radians(p2["lat"]), math.radians(p2["lng"])
        dlon = lon2 - lon1
        y = math.sin(dlon) * math.cos(lat2)
        x = math.cos(lat1)*math.sin(lat2) - math.sin(lat1)*math.cos(lat2)*math.cos(dlon)
        return (math.degrees(math.atan2(y, x)) + 360) % 360

    def sample_points_on_paths(self, paths: List[List[Dict[str, float]]], interval_m: int) -> List[Dict[str, float]]:
        """
        Generates sample points along path segments at regular intervals.
        """
        points = []
        for segment in paths:
            if len(segment) < 2:
                continue
            acc = 0.0
            for i in range(len(segment) - 1):
                p1, p2 = segment[i], segment[i + 1]
                seg_len = self.haversine(p1, p2)
                bearing = self.bearing(p1, p2)
                while acc <= seg_len:
                    frac = acc / seg_len if seg_len > 0 else 0
                    lat = p1["lat"] + (p2["lat"] - p1["lat"]) * frac
                    lng = p1["lng"] + (p2["lng"] - p1["lng"]) * frac
                    points.append({"lat": lat, "lng": lng, "heading": bearing})
                    acc += interval_m
                acc -= seg_len
        return points

    def fetch_batch_b64(self, targets: List[Dict]) -> List[Dict]:
        """
        Fetches a batch of GSV images in parallel using multi-threading.
        """
        results = []
        print(f"[GSV Service] Starting parallel fetch for {len(targets)} targets...")
        
        with concurrent.futures.ThreadPoolExecutor(max_workers=10) as executor:
            # Map targets to future objects
            future_to_target = {
                executor.submit(
                    self.fetch_image_b64, 
                    t.get("lat"), t.get("lng"), t.get("heading", 0)
                ): t for t in targets
            }
            
            for future in concurrent.futures.as_completed(future_to_target):
                target = future_to_target[future]
                try:
                    img_b64 = future.result()
                    results.append({**target, "img_b64": img_b64})
                except Exception as e:
                    print(f"[GSV Service] Batch fetch error for {target.get('lat')}, {target.get('lng')}: {e}")
                    results.append({**target, "img_b64": None})
        
        print(f"[GSV Service] Parallel fetch complete. Got {len(results)}/{len(targets)} results.")
        return results

    def get_archive_path(self, lat: float, lng: float, heading: float, city: str = "global", geoid: str = None) -> Path:
        """Constructs a consistent disk path for a GSV image."""
        lat_s, lng_s = f"{lat:.6f}", f"{lng:.6f}"
        heading_s = f"{int(heading)}"
        
        # Base folder for the city
        base_dir = self.cache_dir.parent / "archive" / city.lower()
        
        # Subfolder for the GEOID if provided
        archive_dir = base_dir / geoid if geoid else base_dir
        archive_dir.mkdir(parents=True, exist_ok=True)
        
        return archive_dir / f"{lat_s}_{lng_s}_{heading_s}.webp"

    def fetch_and_archive_image(self, lat: float, lng: float, heading: float, city: str = "global", geoid: str = None, size: str = "400x250") -> Optional[str]:
        """
        Universal image fetcher:
        1. Checks global disk archive (Cost: 0)
        2. Checks metadata (Free)
        3. Fetches API (Paid)
        4. Archives to disk for all future module use.
        """
        archive_path = self.get_archive_path(lat, lng, heading, city, geoid)
        
        # 1. Check local archive first
        if archive_path.exists():
            print(f"[GSV Service] Global Archive HIT: {archive_path.name}")
            with open(archive_path, "rb") as f:
                return base64.b64encode(f.read()).decode()

        # 2. Fetch from API (Paid Request)
        # We use fetch_image_b64 which already includes the Metadata check
        img_b64 = self.fetch_image_b64(lat, lng, heading, size)
        
        if img_b64:
            # 3. Convert to WebP and Save (Archive for future)
            try:
                from PIL import Image
                import io
                
                img_data = base64.b64decode(img_b64)
                img = Image.open(io.BytesIO(img_data))
                
                # Save as WebP with optimized quality
                img.save(archive_path, "WEBP", quality=85, method=6)
                print(f"[GSV Service] Archived to global cache: {archive_path.name}")
            except Exception as e:
                print(f"[GSV Service] Archiving failed for {archive_path.name}: {e}")
                
        return img_b64
