
import sys
import os
import time

# Add backend to path
sys.path.append(os.path.join(os.getcwd(), 'backend'))

from weather_service import weather_service

def test_weather():
    lat, lon = -1.286389, 36.817223 # Nairobi
    print(f"Testing weather fetching for Nairobi: {lat}, {lon}")
    
    start = time.time()
    try:
        content = weather_service.fetch_epw(lat, lon)
        fetch_done = time.time()
        print(f"Fetch completed in {fetch_done - start:.2f}s")
        
        metadata = weather_service.parse_epw(content)
        parse_done = time.time()
        print(f"Parse completed in {parse_done - fetch_done:.2f}s")
        print(f"Total time: {parse_done - start:.2f}s")
        
        print(f"City: {metadata['city']}, Country: {metadata['country']}")
        print(f"Month 1 Avg Temp: {metadata['monthly_average_temp'][0]:.2f}")
        
    except Exception as e:
        print(f"Error: {e}")

if __name__ == "__main__":
    test_weather()
