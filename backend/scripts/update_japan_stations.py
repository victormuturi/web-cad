
import json
import os
import re
import time
import requests
from pathlib import Path
import osmnx as ox

# Constants
INDEX_FILE = "backend/japan_index.html"
STATIONS_FILE = "backend/data/stations.json"
BASE_URL = "https://climate.onebuilding.org/WMO_Region_2_Asia/JPN_Japan/"

def parse_japan_index(file_path):
    """
    Parses the japan_index.html to extract station info.
    Returns a dict keyed by station_id with metadata.
    """
    print(f"Parsing {file_path}...")
    with open(file_path, "r", encoding="utf-8") as f:
        content = f.read()

    # Regex to find links to ZIP files
    # Typical link: href="AI_Aichi/JPN_AI_Chubu.Centrair.Intl.AP.476345_TMYx.2007-2021.zip"
    # We want the 2007-2021 files preferably as they are current TMYx
    
    # Matches href="PREF_Name/FILENAME.zip"
    # We prioritize 2007-2021, but will take others if that misses.
    
    stations = {}
    
    # Find all zip links
    links = re.findall(r'href="([^"]+\.zip)"', content)
    
    for link in links:
        if "TMYx" not in link:
            continue
            
        # Example: AI_Aichi/JPN_AI_Chubu.Centrair.Intl.AP.476345_TMYx.2007-2021.zip
        parts = link.split('/')
        if len(parts) != 2:
            continue
            
        region_dir = parts[0] # AI_Aichi
        filename = parts[1]   # JPN_AI_Chubu.Centrair.Intl.AP.476345_TMYx.2007-2021.zip
        
        # Extract meaningful ID and City
        # Region: AI_Aichi -> Aichi
        prefecture = region_dir.split('_')[1] if '_' in region_dir else region_dir
        
        # Parse filename for city/location name
        # JPN_AI_Chubu.Centrair.Intl.AP.476345_TMYx.2007-2021.zip
        # JPN_{Code}_{CityName}.{Detail}...
        name_parts = filename.split('_')
        if len(name_parts) < 3:
            continue
            
        # country = name_parts[0] # JPN
        # pref_code = name_parts[1] # AI
        remainder = name_parts[2] # Chubu.Centrair.Intl.AP.476345...
        
        # The city name is usually the first part of the remainder before dots or numbers
        # But sometimes it has dots: Chubu.Centrair
        # Let's take the string up to the first digit or known suffix
        
        city_segment = remainder.split('.')[0]
        
        # ID: unique identifier for our DB
        station_id = f"JPN_{city_segment}_{prefecture}"
        
        # We prefer the most recent year range. 
        # Logic: If we already have this city, check if this file is 'better' (newer year range)
        # Checking if "2007-2021" is in string is a simple heuristic
        
        is_preferred = "2007-2021" in filename
        
        if station_id in stations:
            if not is_preferred:
                continue # Keep existing if new one isn't preferred
        
        full_url = BASE_URL + link
        
        stations[station_id] = {
            "id": station_id,
            "city": city_segment,
            "province": prefecture, # Extra field we can use
            "country": "Japan",
            "url": full_url,
            "filename": filename
        }
    
    print(f"Found {len(stations)} unique locations.")
    return stations

def geocode_station(city, prefecture):
    """
    Uses OSMNX to find lat/lon for City, Prefecture, Japan
    """
    query = f"{city}, {prefecture}, Japan"
    try:
        # print(f"Geocoding: {query}")
        # ox.geocode returns (lat, lon)
        location = ox.geocode(query)
        return location
    except Exception as e:
        # Try just city and Japan
        try:
             # print(f"Retry geocoding: {city}, Japan")
             location = ox.geocode(f"{city}, Japan")
             return location
        except:
            print(f"xx Failed to geocode: {query}")
            return None

def update_stations_json(new_stations):
    """
    Updates the existing stations.json file with new data.
    """
    if os.path.exists(STATIONS_FILE):
        with open(STATIONS_FILE, "r") as f:
            current_stations = json.load(f)
    else:
        current_stations = []

    # Convert list to dict for easy update
    station_map = {s["id"]: s for s in current_stations}
    
    updated_count = 0
    added_count = 0
    
    print(f"Starting geocoding for {len(new_stations)} stations...")
    
    # Process new stations
    for s_id, s_data in new_stations.items():
        # Check if already exists AND has lat/lon
        if s_id in station_map and "lat" in station_map[s_id]:
            # Update URL if changed, but skip geocode
            if station_map[s_id]["url"] != s_data["url"]:
                station_map[s_id]["url"] = s_data["url"]
                # print(f"Updated URL for {s_id}")
            continue
            
        # Needs geocoding
        city = s_data["city"]
        pref = s_data["province"]
        
        # Artificial delay to be nice to Nominatim if using it (OSMNX defaults to Nominatim)
        time.sleep(1.1) 
        
        coords = geocode_station(city, pref)
        if coords:
            s_data["lat"] = coords[0]
            s_data["lon"] = coords[1]
            station_map[s_id] = s_data
            if s_id in station_map:
                updated_count += 1
            else:
                added_count += 1
            print(f"++ Geocoded {city}, {pref}: {coords}")
        else:
            # Fallback for Tokyo special wards if needed, or manual fix
            # For now we skip if we can't find it
            pass

    # Save back to file
    final_list = list(station_map.values())
    
    # Sort by country then city
    final_list.sort(key=lambda x: (x["country"], x["city"]))
    
    with open(STATIONS_FILE, "w") as f:
        json.dump(final_list, f, indent=4)
        
    print(f"Finished. Added/Updated {len(final_list)} stations in total.")

if __name__ == "__main__":
    if not os.path.exists(INDEX_FILE):
        print(f"Error: {INDEX_FILE} not found. Please run this from project root.")
        exit(1)
        
    extracted_stations = parse_japan_index(INDEX_FILE)
    update_stations_json(extracted_stations)
