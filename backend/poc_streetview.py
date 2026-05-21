import os
import requests
from dotenv import load_dotenv

# Trying the other key from vision_service.py
api_key = "AIzaSyB5VJ2pdObgz5wDQ8ipn4M-M2vMV3zEf2A"

def check_metadata(lat, lng):
    url = f"https://maps.googleapis.com/maps/api/streetview/metadata?location={lat},{lng}&key={api_key}"
    resp = requests.get(url)
    print(f"Metadata Response: {resp.status_code} - {resp.json()}")
    return resp.json().get("status") == "OK"

def fetch_street_view(lat, lng, heading=0, pitch=0):
    url = f"https://maps.googleapis.com/maps/api/streetview?size=600x400&location={lat},{lng}&heading={heading}&pitch={pitch}&key={api_key}"
    print(f"Fetching Image: {url.replace(api_key, 'HIDDEN')}")
    response = requests.get(url)
    if response.status_code == 200:
        with open("backend/poc_streetview.jpg", "wb") as f:
            f.write(response.content)
        print("Success: Image saved to backend/poc_streetview.jpg")
    else:
        print(f"Error: {response.status_code} - {response.text}")

if __name__ == "__main__":
    # Times Square, NY
    lat, lng = 40.7580, -73.9855
    if check_metadata(lat, lng):
        fetch_street_view(lat, lng, heading=0)
    else:
        print("Metadata check failed. Street View might not be enabled for this key.")
