import requests
import datetime

class EnvironmentService:
    def get_surface_temperature(self, lat: float, lng: float):
        """
        Fetches Earth Skin Temperature (Surface Temp) from NASA POWER API.
        Returns the average of the last valid week.
        """
        try:
            # Calculate dates: 2 weeks ago to 1 week ago (to ensure data availability)
            end_date = datetime.datetime.now() - datetime.timedelta(days=7)
            start_date = end_date - datetime.timedelta(days=7)
            
            start_str = start_date.strftime("%Y%m%d")
            end_str = end_date.strftime("%Y%m%d")

            url = "https://power.larc.nasa.gov/api/temporal/daily/point"
            params = {
                "parameters": "TS", # Earth Skin Temperature
                "community": "SB",
                "longitude": lng,
                "latitude": lat,
                "start": start_str,
                "end": end_str,
                "format": "JSON"
            }
            
            resp = requests.get(url, params=params, timeout=10)
            if resp.status_code != 200:
                print(f"NASA POWER Error: {resp.status_code}")
                return None

            data = resp.json()
            ts_data = data.get('properties', {}).get('parameter', {}).get('TS', {})
            
            # Filter out -999 (No Data)
            valid_temps = [v for v in ts_data.values() if v > -100]
            
            if not valid_temps:
                return None
                
            avg_temp = sum(valid_temps) / len(valid_temps)
            return {
                "average_surface_temp": avg_temp,
                "unit": "C",
                "source": "NASA POWER (Satellite Derived)",
                "source": "NASA POWER (Satellite Derived)",
                "observation_period": f"{start_str}-{end_str}",
                "season": "Current"
            }
        except Exception as e:
            print(f"Environment Service Error: {e}")
            return None

    def get_seasonal_temp(self, lat: float, lng: float, season: str):
        """
        Fetches historical typical temperature for a season (using last complete year).
        Season: winter, spring, summer, fall
        """
        year = datetime.datetime.now().year - 1
        
        # Define approximate mid-season weeks (Northern Hemisphere)
        # We can flip for Southern if needed, but assuming US/North for now based on context
        params_map = {
            "winter": (f"{year}0115", f"{year}0122"),
            "spring": (f"{year}0415", f"{year}0422"),
            "summer": (f"{year}0715", f"{year}0722"),
            "fall": (f"{year}1015", f"{year}1022")
        }
        
        if season.lower() not in params_map:
            return None
            
        start_str, end_str = params_map[season.lower()]
        
        return self._fetch_nasa(lat, lng, start_str, end_str, season)

    def _fetch_nasa(self, lat, lng, start_str, end_str, label):
        try:
            url = "https://power.larc.nasa.gov/api/temporal/daily/point"
            params = {
                "parameters": "TS", 
                "community": "SB",
                "longitude": lng,
                "latitude": lat,
                "start": start_str,
                "end": end_str,
                "format": "JSON"
            }
            resp = requests.get(url, params=params, timeout=10)
            if resp.status_code != 200: return None
            
            data = resp.json()
            ts_data = data.get('properties', {}).get('parameter', {}).get('TS', {})
            valid = [v for v in ts_data.values() if v > -100]
            if not valid: return None
            
            return {
                "average_surface_temp": sum(valid) / len(valid),
                "unit": "C",
                "source": f"NASA POWER ({label.title()} {start_str[:4]})",
                "observation_period": f"{start_str}-{end_str}",
                "season": label
            }
        except Exception:
            return None

environment_service = EnvironmentService()
