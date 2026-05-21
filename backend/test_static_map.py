
import os
import requests
from dotenv import load_dotenv

# Load key from .env in root
dotenv_path = os.path.join(os.path.dirname(__file__), '..', '.env')
load_dotenv(dotenv_path)
api_key = os.getenv("VITE_GOOGLE_MAPS_API_KEY")

def fetch_static_map(lat, lng):
    url = f"https://maps.googleapis.com/maps/api/staticmap?center={lat},{lng}&zoom=15&size=600x400&maptype=satellite&key={api_key}"
    print(f"Fetching Satellite Map: {url.replace(api_key, 'HIDDEN')}")
    response = requests.get(url)
    if response.status_code == 200:
        with open("backend/poc_map.jpg", "wb") as f:
            f.write(response.content)
        print("Success: Image saved to backend/poc_map.jpg")
    else:
        print(f"Error: {response.status_code} - {response.text}")

if __name__ == "__main__":
    fetch_static_map(40.7580, -73.9855)
