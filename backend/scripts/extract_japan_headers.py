
import json
import os
import re
import time
import requests
import zipfile
import io
from concurrent.futures import ThreadPoolExecutor

# Constants
INDEX_FILE = "backend/japan_index.html"
STATIONS_FILE = "backend/data/stations.json"
BASE_URL = "https://climate.onebuilding.org/WMO_Region_2_Asia/JPN_Japan/"

def parse_japan_index(file_path):
    print(f"Parsing {file_path}...")
    with open(file_path, "r", encoding="utf-8") as f:
        content = f.read()

    stations = {}
    links = re.findall(r'href="([^"]+\.zip)"', content)
    
    for link in links:
        if "TMYx" not in link:
            continue
            
        parts = link.split('/')
        if len(parts) != 2:
            continue
            
        region_dir = parts[0]
        filename = parts[1]
        
        prefecture = region_dir.split('_')[1] if '_' in region_dir else region_dir
        
        name_parts = filename.split('_')
        if len(name_parts) < 3:
            continue
            
        remainder = name_parts[2]
        city_segment = remainder.split('.')[0]
        
        station_id = f"JPN_{city_segment}_{prefecture}"
        is_preferred = "2007-2021" in filename
        # Prefer 2007-2021 and not JGMY
        
        if station_id in stations:
            if not is_preferred:
                continue
        
        full_url = BASE_URL + link
        
        stations[station_id] = {
            "id": station_id,
            "city": city_segment,
            "province": prefecture,
            "country": "Japan",
            "url": full_url,
            "filename": filename
        }
    
    print(f"Found {len(stations)} unique locations.")
    return stations

def process_station(s_data):
    """
    Downloads ZIP, extracts header, finds lat/lon.
    Returns (id, s_data_with_lat_lon) or None on failure.
    """
    url = s_data["url"]
    s_id = s_data["id"]
    
    try:
        # Download with timeout
        resp = requests.get(url, timeout=10)
        resp.raise_for_status()
        
        with zipfile.ZipFile(io.BytesIO(resp.content)) as z:
            epw_file = next((n for n in z.namelist() if n.endswith('.epw')), None)
            if not epw_file:
                return None
            
            with z.open(epw_file) as f:
                first_line = f.readline().decode('utf-8', errors='ignore')
                # LOCATION,City,Province,Country,Source,WMO,Lat,Lon,TZ,Elev
                parts = first_line.split(',')
                if len(parts) > 8:
                    s_data["lat"] = float(parts[6])
                    s_data["lon"] = float(parts[7])
                    try:
                        s_data["elevation"] = float(parts[9])
                    except:
                        pass
                    return (s_id, s_data)
    except Exception as e:
        print(f"Failed to process {s_id}: {e}")
        return None
    return None

def update_stations_json_fast(new_stations):
    if os.path.exists(STATIONS_FILE):
        with open(STATIONS_FILE, "r") as f:
            current_stations = json.load(f)
    else:
        current_stations = []

    station_map = {s["id"]: s for s in current_stations}
    
    print(f"Downloading & extracting metadata for {len(new_stations)} stations using 20 threads...")
    
    success_count = 0
    
    with ThreadPoolExecutor(max_workers=20) as executor:
        futures = {executor.submit(process_station, s): s_id for s_id, s in new_stations.items()}
        
        for i, future in enumerate(futures):
            res = future.result()
            if res:
                s_id, updated_data = res
                station_map[s_id] = updated_data
                success_count += 1
                if success_count % 10 == 0:
                    print(f"Processed {success_count}/{len(new_stations)}...")
            else:
                pass

    final_list = list(station_map.values())
    final_list.sort(key=lambda x: (x["country"], x["city"]))
    
    with open(STATIONS_FILE, "w") as f:
        json.dump(final_list, f, indent=4)
        
    print(f"Finished. Total stations in DB: {len(final_list)} (Updated {success_count} entries).")

if __name__ == "__main__":
    if not os.path.exists(INDEX_FILE):
        print(f"Error: {INDEX_FILE} not found.")
        exit(1)
        
    extracted_stations = parse_japan_index(INDEX_FILE)
    update_stations_json_fast(extracted_stations)
