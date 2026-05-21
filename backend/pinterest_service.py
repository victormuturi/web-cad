import os
import requests
import json
from typing import Dict, List, Optional, Any

class PinterestService:
    """
    Handles Pinterest OAuth2 and API interactions.
    V5 API Documentation: https://developers.pinterest.com/docs/api/v5/
    """
    
    def __init__(self):
        # In a real app, these would come from environment variables
        self.client_id = os.getenv("PINTEREST_APP_ID", "placeholder_id")
        self.client_secret = os.getenv("PINTEREST_APP_SECRET", "placeholder_secret")
        self.redirect_uri = "http://localhost:8000/auth/pinterest/callback"
        self.api_base = "https://api.pinterest.com/v5"
        
        # In-memory token storage for this single-user local demo
        self.access_token: Optional[str] = None

    def get_auth_url(self) -> str:
        """
        Generates the OAuth2 authorization URL.
        """
        scopes = "boards:read,pins:read"
        auth_url = (
            f"https://www.pinterest.com/oauth/"
            f"?client_id={self.client_id}"
            f"&redirect_uri={self.redirect_uri}"
            f"&response_type=code"
            f"&scope={scopes}"
        )
        return auth_url

    def exchange_code_for_token(self, code: str) -> bool:
        """
        Exchanges the authorization code for an access token.
        """
        # For development/demo purposes without a real app approved, 
        # we might fail here if the credentials aren't real.
        if self.client_id == "placeholder_id":
             print("Pinterest Service: Using placeholder credentials. Token exchange simulated.")
             self.access_token = "simulated_token_12345"
             return True

        url = f"{self.api_base}/oauth/token"
        headers = {
            "Authorization": f"Basic {self._get_basic_auth()}",
            "Content-Type": "application/x-www-form-urlencoded"
        }
        data = {
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": self.redirect_uri
        }

        try:
            response = requests.post(url, headers=headers, data=data)
            if response.status_code == 200:
                self.access_token = response.json().get("access_token")
                return True
            else:
                print(f"Pinterest Auth Failed: {response.text}")
                return False
        except Exception as e:
            print(f"Pinterest Auth Error: {e}")
            return False

    def get_user_boards(self) -> List[Dict[str, Any]]:
        """
        Fetches the user's boards.
        """
        if not self.access_token:
            return []
            
        if self.access_token == "simulated_token_12345":
            return self._get_mock_boards()

        url = f"{self.api_base}/boards"
        headers = {"Authorization": f"Bearer {self.access_token}"}
        
        try:
            response = requests.get(url, headers=headers)
            if response.status_code == 200:
                return response.json().get("items", [])
            return []
        except Exception as e:
            print(f"Fetch Boards Error: {e}")
            return []

    def get_board_pins(self, board_id: str) -> List[Dict[str, Any]]:
        """
        Fetches pins from a specific board.
        """
        if not self.access_token:
            return []

        if self.access_token == "simulated_token_12345":
             return self._get_mock_pins(board_id)

        url = f"{self.api_base}/boards/{board_id}/pins"
        headers = {"Authorization": f"Bearer {self.access_token}"}
        
        try:
            response = requests.get(url, headers=headers)
            if response.status_code == 200:
                return response.json().get("items", [])
            return []
        except Exception as e:
            print(f"Fetch Pins Error: {e}")
            return []

    def analyze_pin_image(self, pin_data: Dict[str, Any]) -> Dict[str, Any]:
        """
        Analyzes a pin's image to extract design prompts.
        Uses a heuristic or AI service (simulated for now).
        """
        title = pin_data.get("title", "")
        desc = pin_data.get("description", "")
        # Heuristic extraction
        style = "Modern"
        if "brick" in desc.lower() or "brick" in title.lower(): style = "Industrial Brick"
        if "glass" in desc.lower(): style = "Glass Curtain Wall"
        if "wood" in desc.lower(): style = "Timber Framed"
        
        return {
            "style": style,
            "material": "Mixed",
            "feature": "Extracted from Pin"
        }

    def _get_basic_auth(self) -> str:
        import base64
        creds = f"{self.client_id}:{self.client_secret}"
        return base64.b64encode(creds.encode()).decode()

    def _get_mock_boards(self):
        return [
            {"id": "board_1", "name": "Facade Inspiration", "description": "Modern facades"},
            {"id": "board_2", "name": "Materiality", "description": "Textures and materials"},
            {"id": "board_3", "name": "Roof Gardens", "description": "Green roof ideas"}
        ]

    def _get_mock_pins(self, board_id: str):
        # Return some placeholder images for demo UI
        base_pins = [
            {"id": "pin_1", "title": "Glass Facade", "description": "Modern glass curtain wall with steel details.", "media": {"images": {"400x300": {"url": "https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=400"}}}},
            {"id": "pin_2", "title": "Brick Texture", "description": "Red brick industrial style pattern.", "media": {"images": {"400x300": {"url": "https://images.unsplash.com/photo-1518709414768-a88981a4515d?w=400"}}}},
            {"id": "pin_3", "title": "Vertical Garden", "description": "Lush green vertical wall integration.", "media": {"images": {"400x300": {"url": "https://images.unsplash.com/photo-1459767129954-1b1c1f9b9ace?w=400"}}}},
        ]
        return base_pins

pinterest_service = PinterestService()
