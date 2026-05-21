import sqlite3
from collections import defaultdict
import json
import urllib.request

def get_neighborhood(lat, lng):
    url = f"https://nominatim.openstreetmap.org/reverse?format=json&lat={lat}&lon={lng}&zoom=14"
    req = urllib.request.Request(url, headers={'User-Agent': 'WebCAD-Script/1.0'})
    try:
        with urllib.request.urlopen(req) as response:
            data = json.loads(response.read().decode())
            addr = data.get('address', {})
            return addr.get('neighbourhood') or addr.get('suburb') or addr.get('city_district') or addr.get('city', 'Unknown')
    except Exception as e:
        return f"Error: {e}"

db_path = "/Users/omi/Desktop/CAD/backend/data/sam_retail_images/sam_cache.db"
conn = sqlite3.connect(db_path)
cursor = conn.cursor()

# Get all points
cursor.execute("SELECT lat, lng FROM gsv_cache WHERE features_json IS NOT NULL")
rows = cursor.fetchall()

print(f"Total collected images: {len(rows)}")

# Group by 2 decimal places (~1.1km grid)
grid = defaultdict(list)
for lat, lng in rows:
    grid_key = (round(lat, 2), round(lng, 2))
    grid[grid_key].append((lat, lng))

# Find the top areas
top_areas = sorted(grid.items(), key=lambda x: len(x[1]), reverse=True)[:5]

for i, (grid_key, points) in enumerate(top_areas):
    count = len(points)
    # Calculate centroid
    avg_lat = sum(p[0] for p in points) / count
    avg_lng = sum(p[1] for p in points) / count
    
    neighborhood = get_neighborhood(avg_lat, avg_lng)
    print(f"{i+1}. Area roughly centered at {avg_lat:.5f}, {avg_lng:.5f} ({neighborhood}): {count} images")

conn.close()
