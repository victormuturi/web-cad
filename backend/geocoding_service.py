
import requests
import os
from typing import Optional, Dict, Any
from dotenv import load_dotenv
from pathlib import Path

# Load root .env first, then backend .env so backend takes precedence
load_dotenv(Path(__file__).parent.parent / ".env")
load_dotenv(Path(__file__).parent / ".env")

class GeocodingService:
    def __init__(self):
        self.mapbox_token = os.getenv("VITE_MAPBOX_TOKEN") or os.getenv("MAPBOX_TOKEN")
        self.base_url = "https://api.mapbox.com/geocoding/v5/mapbox.places"

    def geocode(self, query: str, proximity: Optional[str] = None) -> Optional[Dict[str, float]]:
        """
        Converts a location name to coordinates using Mapbox Geocoding API.
        Returns {'lat': float, 'lng': float} or None.
        """
        if not self.mapbox_token:
            print("[GeocodingService] Error: Mapbox token missing.")
            return None

        try:
            # Clean query
            query = query.strip()
            if not query:
                return None

            # Mapbox expects URL-encoded query
            url = f"{self.base_url}/{requests.utils.quote(query)}.json"
            params = {
                "access_token": self.mapbox_token,
                "limit": 1,
            }
            if proximity:
                params["proximity"] = proximity

            response = requests.get(url, params=params, timeout=10)
            if response.status_code != 200:
                print(f"[GeocodingService] API Error {response.status_code}: {response.text}")
                return None

            data = response.json()
            features = data.get("features", [])
            if not features:
                return None

            # Mapbox returns [lng, lat]
            center = features[0].get("center")
            if center and len(center) == 2:
                result = {
                    "lng": center[0],
                    "lat": center[1]
                }
                if "bbox" in features[0]:
                    result["bbox"] = features[0]["bbox"]
                if "place_type" in features[0] and features[0]["place_type"]:
                    result["place_type"] = features[0]["place_type"][0]
                return result

            return None

        except Exception as e:
            print(f"[GeocodingService] Exception: {e}")
            return None

geocoding_service = GeocodingService()
