import requests
import math

class TransportService:
    def __init__(self):
        self.ocm_api_url = "https://api.openchargemap.io/v3/poi/"
        # Ideally, API key should be in os.environ
        # self.api_key = os.getenv("OCM_API_KEY") 
        self.api_key = None # Public access (limited)

    def get_ev_stations(self, lat: float, lng: float, radius_km: float = 5.0):
        """
        Fetches EV charging stations from Open Charge Map.
        """
        params = {
            "output": "json",
            "latitude": lat,
            "longitude": lng,
            "distance": radius_km,
            "distanceunit": "KM",
            "maxresults": 20,
            "compact": True,
            "verbose": False
        }
        
        headers = {
            "User-Agent": "WebCAD-Application/1.0"
        }
        
        if self.api_key:
            params["key"] = self.api_key

        try:
            resp = requests.get(self.ocm_api_url, params=params, headers=headers, timeout=5)
            
            if resp.status_code == 403:
                return {
                    "error": "Access Denied (API Key Required)", 
                    "stations": []
                }
            
            if resp.status_code != 200:
                return {"error": f"API Error {resp.status_code}", "stations": []}

            data = resp.json()
            stations = []
            
            for item in data:
                addr = item.get('AddressInfo', {})
                stations.append({
                    "id": item.get('ID'),
                    "title": addr.get('Title'),
                    "lat": addr.get('Latitude'),
                    "lng": addr.get('Longitude'),
                    "address": addr.get('AddressLine1'),
                    "town": addr.get('Town'),
                    "connections": [
                        {
                            "type": c.get('ConnectionType', {}).get('Title'),
                            "power": c.get('PowerKW'),
                            "level": c.get('Level', {}).get('Title')
                        }
                        for c in item.get('Connections', [])
                    ],
                    "usage": item.get('UsageType', {}).get('Title')
                })
                
            return {"stations": stations, "count": len(stations)}

        except Exception as e:
            print(f"EV Fetch Error: {e}")
            return {"error": str(e), "stations": []}

transport_service = TransportService()
