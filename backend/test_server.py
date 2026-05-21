from fastapi.testclient import TestClient
from main import app

client = TestClient(app)
try:
    response = client.get("/analysis/pois/search?lat=38.37&lng=-161.94&query=shinagawa")
    print("Status:", response.status_code)
    print("Response:", response.text)
except Exception as e:
    print("Exception during request:", type(e), e)
