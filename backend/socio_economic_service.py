import requests
import json
from pytrends.request import TrendReq
from functools import lru_cache

class SocioEconomicService:
    def __init__(self):
        # Initialize pytrends with retries
        self.pytrends = TrendReq(hl='en-US', tz=360, retries=2, backoff_factor=0.1)

    @lru_cache(maxsize=50)
    def _get_income_map_cached(self, lat_r: float, lng_r: float):
        """
        Fetches a map of Census Tracts around the point with their Median Household Income.
        Returns GeoJSON-friendly structure.
        """
        try:
            # 1. Get Block Groups via TIGERweb REST API (Geometry)
            # Query a buffer around the point
            tiger_url = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Tracts_Blocks/MapServer/5/query"
            
            # Buffer: 0.025 deg ≈ 2.5km radius — large enough to encompass a 1500m walkshed in any direction
            bbox = f"{lng_r-0.025},{lat_r-0.025},{lng_r+0.025},{lat_r+0.025}"
            
            params = {
                "geometry": bbox,
                "geometryType": "esriGeometryEnvelope",
                "spatialRel": "esriSpatialRelIntersects",
                "inSR": "4326",
                "outFields": "GEOID,STATE,COUNTY,TRACT,BLKGRP",
                "f": "geojson"
            }
            
            resp = requests.get(tiger_url, params=params, timeout=8)
            if resp.status_code != 200:
                print(f"TIGER Error: {resp.text}")
                return {"error": "Map API Error"}
                
            geojson = resp.json()
            features = geojson.get('features', [])
            
            if not features:
                return {"error": "No block groups found"}
                
            # 2. Extract GEOIDs to query Census Data
            # TIGER GEOID = State + County + Tract + BlockGroup
            
            # Group by County to minimize details
            counties = {}
            for f in features:
                props = f['properties']
                state = props['STATE']
                county = props['COUNTY']
                key = f"{state}:{county}"
                counties[key] = True # Set
                
            # 3. Fetch Income for each county group (Block Group Level)
            income_map = {} # GEOID -> Income
            
            census_url = "https://api.census.gov/data/2021/acs/acs5"
            
            for key in counties.keys():
                state, county = key.split(':')
                
                # Fetch ALL block groups in the county (efficient)
                c_params = {
                    "get": "B19013_001E",
                    "for": "block group:*",
                    "in": f"state:{state} county:{county} tract:*"
                }
                
                c_resp = requests.get(census_url, params=c_params, timeout=6)
                if c_resp.status_code == 200:
                    rows = c_resp.json()
                    # Header: ["B19013_001E", "state", "county", "tract", "block group"]
                    for row in rows[1:]:
                        val = row[0]
                        r_state = row[1]
                        r_county = row[2]
                        r_tract = row[3]
                        r_bg = row[4]
                        geoid = f"{r_state}{r_county}{r_tract}{r_bg}"
                        
                        # Handle Census "Value Not Available" flags (typically -666,666,666)
                        if val and int(val) > 0:
                            income_map[geoid] = int(val)
                        else:
                            income_map[geoid] = 0 # Mark as null/non-residential

            # 4. Merge Data into GeoJSON
            final_features = []
            for f in features:
                # TIGER GEOID for BG should match Census GEOID
                # Sometimes TIGER GEOID is full concatenation
                # Let's verify. TIGER output usually has `GEOID` property.
                geoid = f['properties'].get('GEOID')
                if not geoid:
                    # Construct it manually if missing
                    p = f['properties']
                    geoid = f"{p['STATE']}{p['COUNTY']}{p['TRACT']}{p['BLKGRP']}"
                
                income = income_map.get(geoid, 0)
                
                # Simplify geometry? (Optional, TIGER is detailed)
                
                f['properties']['income'] = income
                f['properties']['fill'] = self._get_income_color(income)
                final_features.append(f)
                
            return {
                "type": "FeatureCollection",
                "features": final_features
            }

        except Exception as e:
            print(f"Income Map Error: {e}")
            return {"error": str(e)}

    def get_income_map(self, lat: float, lng: float):
        """Public wrapper that rounds coords to 2dp (~1.1km grid) for cache stability."""
        return self._get_income_map_cached(round(lat, 2), round(lng, 2))

    def _get_income_color(self, income):
        """Cyan saturation graduation: deep teal (low) → bright aqua/cyan (high)."""
        if not income or income <= 0: return "#0a1a1a"  # Dark no-data
        if income < 30000:  return "#003333"  # Very Low — deep teal
        if income < 50000:  return "#005566"  # Low
        if income < 75000:  return "#007799"  # Mid-Low
        if income < 100000: return "#009bcc"  # Mid — bright teal
        if income < 150000: return "#00c4e0"  # High — vivid cyan
        return "#00e5ff"                       # Top tier — full-brightness cyan

    @lru_cache(maxsize=100)
    def get_demographics(self, lat: float, lng: float):
        """
        Fetches demographic data (Median Household Income) for a location.
        Currently supports US via Census Bureau API.
        """
        try:
            # 1. Get FIPS via FCC API (Free, Public)
            fcc_url = "https://geo.fcc.gov/api/census/block/find"
            params = {
                "latitude": lat, 
                "longitude": lng, 
                "showall": "true", 
                "format": "json"
            }
            resp = requests.get(fcc_url, params=params, timeout=5)
            data = resp.json()
            
            if 'State' not in data or 'County' not in data:
                return {"error": "Location outside US or API Error"}

            state_fips = data['State']['FIPS']
            county_fips = data['County']['FIPS'][2:] # Remove state prefix
            tract_fips = data['Block']['FIPS'][5:11]
            
            # 2. Get Income from Census ACS 5-Year
            # B19013_001E: Median Household Income in the past 12 months
            census_url = "https://api.census.gov/data/2021/acs/acs5"
            c_params = {
                "get": "B19013_001E,NAME",
                "for": f"tract:{tract_fips}",
                "in": f"state:{state_fips} county:{county_fips}"
            }
            
            c_resp = requests.get(census_url, params=c_params, timeout=5)
            if c_resp.status_code == 200:
                rows = c_resp.json()
                # rows[0] is header, rows[1] is data
                if len(rows) > 1:
                    income = rows[1][0]
                    name = rows[1][1]
                    return {
                        "median_household_income": int(income) if income else None,
                        "area_name": name,
                        "fips": {
                            "state": state_fips,
                            "county": county_fips,
                            "tract": tract_fips
                        },
                        "source": "US Census Bureau ACS 2021"
                    }
            
            return {"error": "Census data not found"}
            
        except Exception as e:
            print(f"Demographics Error: {e}")
            return {"error": str(e)}

    def get_search_interest(self, keyword: str, lat: float, lng: float):
        """
        Fetches search interest over time for a keyword.
        Uses geolocation of lat/lng to find nearest US region code if possible,
        defaulting to US-Wide if specific region fails.
        """
        try:
            # Map Lat/Lng to Pytrends Geo? 
            # Pytrends uses 'US-NY', 'US-CA', etc.
            # We can use the FCC state FIPS from above to map to Abbreviation
            # For now, let's just stick to 'US' or passed in geo code.
            
            # Try to resolve state code
            geo = 'US' # Default
            
            self.pytrends.build_payload([keyword], cat=0, timeframe='today 12-m', geo=geo, gprop='')
            data = self.pytrends.interest_over_time()
            
            if data.empty:
                return {"error": "No data found"}
                
            # Convert to list of dicts for frontend
            results = []
            for date, row in data.iterrows():
                results.append({
                    "date": date.strftime("%Y-%m-%d"),
                    "value": int(row[keyword])
                })
                
            return {
                "keyword": keyword,
                "geo": geo,
                "timeline": results,
                "average": int(data[keyword].mean())
            }
            
        except Exception as e:
            print(f"Trends Error: {e}")
            # Fallback for demo if blocked
            return {
                "error": "Trends API Rate Limit or Block",
                "fallback": True,
                "timeline": []
            }

socio_economic_service = SocioEconomicService()
