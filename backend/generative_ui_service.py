import json
from typing import Dict, Any, List
from llm_service import llm_service

class GenerativeUIService:
    def __init__(self):
        pass

    def generate_dashboard_schema(self, user_prompt: str, site_context: Dict[str, Any]) -> Dict[str, Any]:
        """
        Takes a natural language research request and context, and outputs a JSON schema 
        defining the UI layout and data keys to bind to.
        """
        print(f"\n[GenerativeUI] === NEW REQUEST ===")
        print(f"[GenerativeUI] User Prompt: {user_prompt}")
        
        # Extract available data keys so the LLM knows what it can plot
        available_keys = []
        if 'density' in site_context:
            available_keys.extend(site_context['density'].keys())
        
        # Check for both "pois" and "poisCount" to be robust to frontend naming variations
        if 'pois' in site_context or 'poisCount' in site_context:
            available_keys.append("pois_list")
        if 'footprints' in site_context or 'footprintsCount' in site_context:
            available_keys.append("footprints_list")
            
        print(f"[GenerativeUI] Extracted Context Keys: {available_keys}")
            
        # --- Intent Classification ---
        # Detect what kind of analysis the user is really asking for
        prompt_lower = user_prompt.lower()
        
        # Classify intent
        if any(kw in prompt_lower for kw in ['path', 'route', 'walk', 'shortest', 'cool', 'shade', 'from', 'to', 'between', 'connection']):
            intent = 'path_routing'
        elif any(kw in prompt_lower for kw in ['neighbourhood', 'neighborhood', 'district', 'area', 'zone', 'block', 'quarter']):
            intent = 'neighbourhood_scale'
        elif any(kw in prompt_lower for kw in ['building', 'footprint', 'height', 'density', 'gsi', 'far', 'floor']):
            intent = 'building_density'
        elif any(kw in prompt_lower for kw in ['logistics', 'delivery', 'truck', 'loading', 'warehouse', 'supply']):
            intent = 'logistics'
        elif any(kw in prompt_lower for kw in ['poi', 'shop', 'store', 'retail', 'restaurant', 'cafe', 'amenity']):
            intent = 'poi_analysis'
        elif any(kw in prompt_lower for kw in ['porosity', 'permeability', 'frontage', 'facade', 'transparency', 'softness', 'edge', 'barrier']):
            intent = 'urban_porosity'
        else:
            intent = 'general'
        
        print(f"[GenerativeUI] Detected intent: {intent}")
        
        # Build intent-aware instructions
        intent_instructions = {
            'urban_porosity': """
            The user is asking about URBAN POROSITY or FRONTAGE character.
            - Guide them to use the "Porosity" lab module if not already active.
            - Show DataCards for 'sky_coverage' and 'softness_score' if available in site_context.
            - Add ActionButtons for interventions:
                - "Fix Visual Barrier" (event: luca:simulate-facade-intervention)
                - "Add Pedestrian Cut-through" (event: luca:simulate-pedestrian-link)
            - Acknowledge their specific finding (e.g., blank walls or low connectivity).
            """,
            'path_routing': """
            The user wants to analyse PATHS or ROUTES between two points.
            - They likely haven't defined a start and end zone yet.
            - Generate a TextPanel explaining what you need from them (origin and destination zones).
            - Add an ActionButtons with "Define Origin Zone" (event: luca:start-drawing-origin) and "Define Destination Zone" (event: luca:start-drawing-destination).
            - Add a DataCard showing total POI count (pois_list.length) to give context.
            - DO NOT give a generic paragraph about pedestrian movement. Guide them to use the map tools.
            """,
            'neighbourhood_scale': """
            The user is asking about a NEIGHBOURHOOD or DISTRICT scale question.
            - Prompt them to define the study area with a site draw.
            - Add an ActionButton for "Draw Study Area" (event: luca:start-drawing).
            - Show a DataCard for Total Buildings (footprints_list.length) and Total POIs (pois_list.length).
            - If footprints data is available, add a BarChart of building types.
            """,
            'building_density': """
            The user is asking about BUILDING DENSITY or FORM.
            - Show DataCards for density metrics if available: gsi, far, average height.
            - Add a BarChart of building types from footprints_list.
            - Add an ActionButton "Draw Site Boundary" (event: luca:start-drawing) to get more precise metrics.
            """,
            'logistics': """
            The user is asking about LOGISTICS or DELIVERY operations.
            - Add an ActionButtons to toggle Logistics Mode: "Activate Logistics Mode" (event: luca:toggle-logistics).
            - Show a DataCard with Total POIs (pois_list.length).
            - Add a short TextPanel: "Logistics mode overlays road suitability and loading zone proximity for the visible area."
            """,
            'poi_analysis': """
            The user is asking about POINTS OF INTEREST (shops, amenities, etc.).
            - Show a DataCard with Total POIs (pois_list.length).
            - Add a PieChart showing POI type distribution (dataKey: pois_list, xAxis: type, yAxis: count).
            - Add an ActionButton "Draw Study Area" (event: luca:start-drawing) to filter POIs within a zone.
            """,
            'general': """
            The user is asking a general urban question.
            - Show a brief TextPanel answering their question in 1-2 sentences. Be direct.
            - Show whatever data cards or charts are most relevant to their question.
            - Add at least one ActionButton to guide them toward a tool, e.g. "Draw Site" (event: luca:start-drawing).
            """
        }
        
        intent_guide = intent_instructions.get(intent, intent_instructions['general'])
            
        system_prompt = f"""
        You are an Urban Analysis Agent with expertise in spatial design. 
        The user has asked: "{user_prompt}"
        
        INTENT DETECTED: {intent}
        
        GUIDANCE FOR THIS INTENT:
        {intent_guide}
        
        AVAILABLE DATA on the current map view:
        {available_keys}
        - pois_list: array of POI objects with keys 'name', 'type', 'lat', 'lng'
        - footprints_list: array of building objects with keys 'type', 'area', 'height', 'year_built'
        
        COMPONENT TYPES (use these EXACT structures):
        - {{"type": "DataCard", "props": {{"title": "string", "value": "pois_list.length OR footprints_list.length OR density.gsi etc", "subtitle": "string"}}}}
        - {{"type": "BarChart", "props": {{"dataKey": "footprints_list", "xAxis": "type", "yAxis": "count", "title": "string"}}}}
        - {{"type": "PieChart", "props": {{"dataKey": "pois_list", "xAxis": "type", "yAxis": "count", "title": "string"}}}}
        - {{"type": "TextPanel", "props": {{"content": "1-2 sentences max"}}}}
        - {{"type": "ActionButtons", "props": {{"actions": [{{"label": "button label", "event": "luca:event-name"}}]}}}}
        
        RULES:
        1. Follow the GUIDANCE FOR THIS INTENT above closely.
        2. Return ONLY valid JSON with a 'layout' array.
        3. Each item in layout MUST follow: {{"type": "COMPONENT_NAME", "props": {{...}}}}
        4. DO NOT write long paragraphs. Guide users to use map tools instead.
        """

        print(f"[GenerativeUI] Sending to LLM...")
        raw_result = llm_service._make_request(system_prompt)
        print(f"[GenerativeUI] Raw LLM Response: {raw_result}")
        
        # Robust parsing: handles cases where LLM returns Markdown blocks or raw strings
        result = None
        if isinstance(raw_result, dict):
            result = raw_result
        elif isinstance(raw_result, str):
            try:
                # Strip markdown code blocks if present
                clean_json = raw_result.strip().replace('```json', '').replace('```', '').strip()
                result = json.loads(clean_json)
                print(f"[GenerativeUI] Successfully parsed JSON from string.")
            except Exception as e:
                print(f"[GenerativeUI] FAILED to parse LLM response: {e}")
        
        if not result or 'layout' not in result:
             print(f"[GenerativeUI] No valid layout found. Returning fallback UI.")
             return {
                 "layout": [
                     {
                         "type": "TextPanel", 
                         "props": {"content": "Sorry, I couldn't generate a valid UI schema for that request. Check logs for details."}
                     }
                 ]
             }
             
        print(f"[GenerativeUI] Returning successful layout with {len(result['layout'])} components.")
        return result

generative_ui_service = GenerativeUIService()
