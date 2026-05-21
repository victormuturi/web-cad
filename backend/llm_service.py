
import os
import json
import requests
from typing import Dict, Any, List, Optional
from dotenv import load_dotenv

from pathlib import Path
from geocoding_service import geocoding_service

# Load .env from the same directory as this file
dotenv_path = Path(__file__).parent / ".env"
load_dotenv(dotenv_path)

class LLMService:
    def __init__(self):
        # Allow env var or fallback for dev
        self.api_key = os.getenv("DEEPSEEK_API_KEY") 
        self.api_url = "https://api.deepseek.com/chat/completions" # Correct DeepSeek endpoint
    
    def analyze_typologies(self, site_data: Dict[str, Any], templates: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Recommends building typologies based on site context and available program templates.
        """
        if not self.api_key:
            return self._heuristic_typology_fallback(site_data, templates)

        try:
            # Construct Typology Prompt
            template_list = "\n".join([f"- {t['id']}: {t['name']} ({t['description']})" for t in templates])
            
            site_context = self._get_context_summary(site_data)
            
            prompt = f"""
            Analyze the following urban site and recommend the best architectural typologies from the provided list.
            
            SITE CONTEXT:
            {site_context}
            
            AVAILABLE TEMPLATES:
            {template_list}
            
            TASK:
            1. Rank the top 5 most suitable templates.
            2. For each, provide a 'match_score' (0-100) and a 'reasoning' why it fits this specific context.
            3. CRITICAL: You MUST justify the selection based on the SITE AREA. (e.g. Do not put a massive mall on a tiny plot).
            4. If appropriate, suggest a "Custom Concept" that combines templates (e.g. 'Clinic + Co-living' if near a Hospital).
            
            OUTPUT JSON FORMAT:
            {{
                "recommendations": [
                    {{
                        "template_id": "string id",
                        "score": 95,
                        "reasoning": "Reason here. MUST mention site scale and neighbors.",
                        "suitability_tags": ["high-density", "transit-oriented"],
                        "custom_concept": "Optional hybrid name"
                    }}
                ],
                "ai_summary": "Overall urban strategy narrative."
            }}
            """
            
            response = self._make_request(prompt)
            if response:
                return response
            return self._heuristic_typology_fallback(site_data, templates)
            
        except Exception as e:
            print(f"[LLM Service] Typology analysis error: {e}")
            return self._heuristic_typology_fallback(site_data, templates)

    def analyze_visual_context(self, image_data: str) -> str:
        """
        Uses a Vision-capable model to analyze the site screenshot.
        Since DeepSeek-V3 is text-only, we might need a secondary provider (e.g. OpenAI) here.
        If no vision key is present, returns a fallback.
        """
        vision_key = os.getenv("OPENAI_API_KEY") or os.getenv("VISION_API_KEY")
        if not vision_key:
            return "Visual analysis unavailable (No Vision API Key found)."

        try:
            headers = {
                "Authorization": f"Bearer {vision_key}",
                "Content-Type": "application/json"
            }
            
            payload = {
                "model": "gpt-4o-mini", # Cost-effective vision
                "messages": [
                    {
                        "role": "user",
                        "content": [
                            {"type": "text", "text": "Analyze this aerial view of a construction site (blue boundary). Describe: 1. Road density/traffic. 2. Crowdedness/Neighboring buildings. 3. Greenery. 4. Potential access points. Keep it brief (3 sentences)."},
                            {"type": "image_url", "image_url": {"url": image_data}} # image_data is data:image/jpeg;base64,...
                        ]
                    }
                ],
                "max_tokens": 150
            }
            
            # Using OpenAI endpoint for vision as standard fallback
            response = requests.post("https://api.openai.com/v1/chat/completions", headers=headers, json=payload, timeout=30)
            if response.status_code == 200:
                return response.json()['choices'][0]['message']['content']
            else:
                print(f"[LLM Service] Vision API Error: {response.text}")
                return "Visual analysis failed."
                
        except Exception as e:
            print(f"[LLM Service] Vision Analysis Exception: {e}")
            return "Visual analysis failed."

    def analyze_strategies(self, site_data: Dict[str, Any], program_data: Dict[str, Any], image_data: Optional[str] = None, count: int = 3) -> Dict[str, Any]:
        """
        Generates N dynamic massing strategies tailored to a specific typology.
        """
        if not self.api_key:
            return self._heuristic_strategies_fallback(site_data, program_data)

        try:
            site_summary = self._get_context_summary(site_data)
            
            # Perform Visual Analysis if image is provided
            visual_summary = "Not provided."
            if image_data:
                print("[LLM Service] Processing visual context...")
                visual_summary = self.analyze_visual_context(image_data)
                
            typology_name = program_data.get('name', 'General Development')
            
            # Extract spaces if available to give AI context
            spaces_list = ""
            if 'spaces' in program_data:
                spaces_list = "\n".join([f"  - {s.get('name', 'Space')} (Default: {s.get('count', 1)})" for s in program_data['spaces']])

            prompt = f"""
            Generate {count} unique, high-performance massing strategies for a {typology_name} on this site.
            
            CRITICAL: Avoid generic tower-on-podium forms unless explicitly requested. 
            Aim for high geometric variance and bold formal moves.
            IMPORTANT: Diversify your strategies. Do not always rely on `lift` for density. 
            Explore other vertical and horizontal strategies like `cascade`, `finger`, `porous` (void-based), and `cantilever`.
            If the site is crowded, consider stepping back or creating internal voids. 
            If open, consider spreading the program across the site.

            **SKIN & FACADE**:
            You must define a "skin" for the building. This can be:
            1. 'fabric': A continuous, drape-like wrapper (e.g. for organic/soft forms).
            2. 'geometric': A pattern of panels or louvers (e.g. for high-tech/parametric forms).
            3. 'parametric': Responsive, gradient-based patterns.
            
            Include a "skin" object in your strategy definition.

            {site_data.get('_test_hint', '')}
            
            CONTEXT:
            {site_summary}
            
            VISUAL OBSERVATIONS (Aerial View):
            {visual_summary}
            
            PROGRAM:
            - Typology: {typology_name}
            - Description: {program_data.get('description', '')}
            - Base Composition:
            {spaces_list}
            
            TASK:
            Translate the environmental requirements into a "Volumetric Grammar" - a set of deterministic geometric operations.
            Do not just give vague descriptions. You must output the operations that CREATE the form.
            
            1. **Analyze** the site (Sun, Wind, Noise) AND the Visual Observations (e.g. if crowded, step back; if open, spread out).
            2. **Define Form Logic**: 
               - Instead of picking a standard shape, define how the building responds to the site using geometric operations.
             3. **Choose Footprint Shape**: 
               - 'site_fit' (Recommended), 'rectangular', 'circular', 'l_shape', 'u_shape'.
             4. **Choose Circulation Strategy**:
               - 'central_core', 'perimeter_cores', 'atrium', 'distributed', 'external'.
               
            5. **Define Operations** to sculpt that archetype:
                - `lift`: Raise part of the building for public connectivity or transit integration (value = meters). REQUIRED: provide `space_description` (e.g. "Public Retail Plaza").
                - `rotate`: Orient the massing (value = degrees, axis='z' default).
                - `step`: Create terraces (count = number of steps). REQUIRED: provide `space_description` (e.g. "Shared Roof Garden").
                - `taper`: Shrink upper floors (value = ratio 0.5-0.9).
                - `shift`: Offset blocks for variety (value = ratio or meters).
                - `void`: Carve out gardens/wind corridors. REQUIRED: provide `space_description` (e.g. "Sky Atrium for Cooling").
                - `scale`: Resize massing (value = ratio).
                - `shrink`: Offset footprint inward (value = ratio).
                - `cantilever`: Extend parts outward.
                - `twist`: progressive rotation.
                - `slice`: cut with plane.
                - `fragment`: Break a solid mass into individual "pixel" units or clusters (value = 'units' | 'clusters').
                - `disperse`: Spread fragmented units across the footprint or site boundary (value = ratio 0.1-0.5).
                - `extrude`: Add detail/depth to the envelope (value = meters).
                - `landscape`: Convert a ground-level block into a softscape/vegetation zone (target = 'base').
                - `access_path`: Generate a pedestrian path from site boundary to building (target = 'base').
                - `loading_dock`: Designate a service entry point (target = 'base').
             
             CRITICAL: If the goal is "Granularity", use `fragment`. This allows the user to see individual program units (e.g. 50 apartments) as distinct volumes rather than one big block.

             6. **Targeting**: You can specify `target`: 'all', 'top', 'bottom', 'middle', 'base', 'tower', 'unit'.
             7. **Adjust Program**: Add/remove specific spaces to fit the strategy.
            
            OUTPUT JSON FORMAT:
            {{
                "typology_recommendation": "Refined Name",
                "typology_reasoning": "Reason",
                "strategies": [
                    {{
                        "id": "strategy_slug",
                        "name": "Creative Name",
                        "description": "Narrative description.",
                        "archetype": "custom",
                        "footprint_shape": "site_fit | rectangular | circular | l_shape | u_shape",
                        "circulation_strategy": "central_core | perimeter_cores | atrium",
                        "operations": [
                            {{ "type": "lift", "value": 6, "space_description": "Public Market Plaza" }},
                            {{ "type": "rotate", "value": 15, "description": "Align to wind" }},
                            {{ "type": "taper", "value": 0.8, "target": "top" }},
                            {{ "type": "step", "count": 3, "target": "top", "space_description": "Sunset Viewing Terraces" }}
                        ],
                        "constraints": {{
                            "solar_priority": "shade_over_gain | maximize_gain",
                            "ventilation": "maximize_cross | shielded", 
                            "noise_buffering": "high | medium | low"
                        }},
                        "skin": {{
                            "type": "fabric | geometric | parametric",
                            "pattern": "voronoi | diagonal | perforated | drape",
                            "opacity": 0.4,
                            "color_hex": "#cccccc"
                        }},
                        "weights": {{
                            "orientation_weight": 0.8,
                            "green_ratio_target": 0.3,
                            "coverage_target": 0.4,
                            "public_ground_ratio": 0.2
                        }},
                        "program_adjustments": [
                             {{ "space_name": "Sky Garden", "count_adjustment": 2, "reason": "Added for cooling" }}
                        ]
                    }}
                ]
            }}
            """

            
            result = self._make_request(prompt)
            if result:
                return result
            return self._heuristic_strategies_fallback(site_data, program_data)
            
        except Exception as e:
            print(f"[LLM Service] Strategy analysis error: {e}")
    def analyze_field_rules(self, site_data: Dict[str, Any], program_data: Dict[str, Any], current_weights: Dict[str, float]) -> Dict[str, Any]:
        """
        Analyzes the site and program to "tune" the Voxel Engine rules.
        Instead of picking a shape, it suggests:
        1. Weight adjustments (e.g. "Increase Solar due to latitude").
        2. Narrative explaining the emergent form.
        """
        if not self.api_key:
            return {
                "narrative": "Offline Field Mode: Generating form based on pure site physics.",
                "tuned_weights": current_weights,
                "strategy_name": "Contextual Field"
            }

        try:
            site_summary = self._get_context_summary(site_data)
            
            prompt = f"""
            Act as a Computational Design Expert using a Voxel Growth Engine.
            
            SITE CONTEXT:
            {site_summary}
            
            PROGRAM:
            {program_data.get('name', 'General')}
            
            USER WEIGHTS:
            {json.dumps(current_weights)}
            
            TASK:
            1. Analyze the site physics (Sun, Wind, Noise, Views).
            2. Suggest "Tuned Weights" for the voxel engine. 
               - If the site is noisy, increase noise_weight. 
               - If latitude is high, increase solar_weight.
            3. **Analyze Public vs Private Zoning**:
               - Infer where the "Public Front" vs "Private Back" is based on roads/context.
               - DEFINE: `privacy_strategy` (e.g. "Retail faces Road A (North), Housing retreats to South").
            4. Generate a Creative, Non-Generic Strategy Name.
               - CRITICAL: Do NOT use generic terms like "Canyon", "Finger", "Tower", or "Courtyard".
               - Instead, describe the *action* of the fields (e.g. "Heliotropic Stacking", "Acoustic Retreat", "Access-Driven Erosion", "Solar Terracing").
               - BASE THE NAME ON THE DOMINANT WEIGHTS.
            5. Write a brief narrative explaining what form will likely emerge from these rules.
            
            OUTPUT JSON:
            {{
                "strategy_name": "string",
                "narrative": "string",
                "privacy_strategy": "string", 
                "tuned_weights": {{ "solar": 0.5, "view": 0.5, "noise": 0.5, "access": 0.5 }},
                "reasoning": "string"
            }}
            """
            
            result = self._make_request(prompt)
            if result:
                return result
            # Fallback
            return {
                "narrative": "AI tuning failed, using raw weights.",
                "tuned_weights": current_weights,
                "strategy_name": "Field Aggregation"
            }
            
        except Exception as e:
            print(f"[LLM Service] Field analysis error: {e}")
            return {
                "narrative": "Error in AI analysis.",
                "tuned_weights": current_weights,
                "strategy_name": "Field Aggregation"
            }


    def sculpt_massing(self, prompt: str, current_strategy: Dict[str, Any], site_data: Dict[str, Any], current_metrics: Dict[str, Any]) -> Dict[str, Any]:
        """
        Updates an existing massing strategy based on a natural language prompt.
        """
        if not self.api_key:
            return {"status": "error", "message": "API Key missing for sculpting."}

        try:
            site_summary = self._get_context_summary(site_data)
            
            sculpt_prompt = f"""
            You are an AI Architect. You are "sculpting" a 3D massing model via a Volumetric Grammar.
            
            USER REQUEST: "{prompt}"
            
            CURRENT STRATEGY:
            {json.dumps(current_strategy, indent=2)}
            
            CURRENT METRICS:
            - GFA: {current_metrics.get('gfa', 0)} m2
            - FAR: {current_metrics.get('far', 0)}
            - Coverage: {current_metrics.get('coverage', 0)}%
            - Levels: {current_metrics.get('levels', 0)}
            
            SITE CONTEXT:
            {site_summary}
            
            TASK:
            1. Analyze the user's request.
            2. Update the 'operations' list in the grammar to achieve the requested change.
            3. You can MODIFY existing operations, ADD new ones, or REMOVE ones.
            4. Operations available: lift, rotate, taper, step, shift, void.
            5. You can also target specific floors by adding a "target_level" or "level_range" to an operation.
            6. If the user asks for information, provide it in the 'ai_message' field.
            
            OUTPUT JSON FORMAT:
            {{
                "strategy": {{
                   "name": "Updated Strategy Name",
                   "archetype": "current archetype",
                   "operations": [...]
                }},
                "ai_message": "A brief explanation of what was changed (CLI style).",
                "suggested_questions": ["What about solar?", "Show me the floor plan?"]
            }}
            """
            
            result = self._make_request(sculpt_prompt)
            return result
            
        except Exception as e:
            print(f"[LLM Service] Sculpting error: {e}")
            return {"status": "error", "message": str(e)}

    def _make_request(self, prompt: str) -> Any:
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json"
        }
        payload = {
            "model": "deepseek-chat",
            "messages": [
                {"role": "system", "content": "You are a world-class architectural and urban designer. Output valid JSON only."},
                {"role": "user", "content": prompt}
            ],
            "response_format": {"type": "json_object"},
            "temperature": 0.7
        }
        
        # DEBUG: Print exact prompt
        if os.getenv("LLM_DEBUG") == "true":
            print("\n" + "="*80)
            print(" SENT PROMPT ".center(80, "#"))
            print("="*80)
            print(prompt)
            print("="*80 + "\n")
        
        try:
            print(f"\n[DeepSeek Request] {payload.get('model')}\n")
            response = requests.post(self.api_url, headers=headers, json=payload, timeout=60)
            if response.status_code != 200:
                print(f"[LLM Service] API Error {response.status_code}: {response.text}")
                return None
                
            data = response.json()
            content = data['choices'][0]['message']['content']
            
            if "```json" in content:
                content = content.split("```json")[1].split("```")[0]
            elif "```" in content:
                content = content.split("```")[1].split("```")[0]
                
            return json.loads(content.strip())
        except Exception as e:
            print(f"[LLM Service] API request failure: {e}")
        return None

    def _get_context_summary(self, site_data: Dict[str, Any]) -> str:
        """
        Generates a rich, proximity-weighted summary of the site context for the AI.
        """
        import math
        
        lat = site_data.get('lat', 0)
        lng = site_data.get('lng', 0)
        climate = "Tropical" if abs(lat) < 23.5 else "Temperate"
        winds = site_data.get('wind_direction', 'Variable')
        
        # 1. Transport Analysis
        roads = site_data.get('roads', [])
        road_cap = sum([r.get('estimated_capacity', 0) for r in roads])
        transport_desc = f"{len(roads)} roads (Capacity Index: {road_cap})"
        if road_cap > 5000: transport_desc += " - High Connectivity / Major Arteries"
        elif road_cap > 2000: transport_desc += " - Moderate Access"
        else: transport_desc += " - Low/Local Access Only"

        # 2. Weighted Neighborhood Mix (The User Request)
        pois = site_data.get('pois', []) # Use raw POI array if available, or fallback
        
        weighted_mix: Dict[str, float] = {}
        immediate_neighbors: List[str] = []
        
        if pois:
            for p in pois:
                p_lat = p.get('coords', {}).get('lat', lat)
                p_lng = p.get('coords', {}).get('lng', lng)
                p_type = p.get('type', 'unknown')
                
                # Distance Calc (Approx Haversine or simple Euclidean for small scale)
                # 1 deg lat approx 111km
                d_lat = (p_lat - lat) * 111
                d_lng = (p_lng - lng) * 111 * math.cos(math.radians(lat))
                dist_km = math.sqrt(d_lat**2 + d_lng**2)
                
                # Weight: 1.0 at 0m, 0.1 at 1km
                weight = max(0.1, 1.0 - dist_km)
                
                weighted_mix[p_type] = weighted_mix.get(p_type, 0) + weight
                
                if dist_km < 0.1: # < 100m
                    immediate_neighbors.append(f"{p.get('name', p_type)} ({int(dist_km*1000)}m)")
        
        # Sort mix by weight
        sorted_mix = sorted(weighted_mix.items(), key=lambda x: x[1], reverse=True)
        top_3_mix = [f"{k} (Score: {v:.1f})" for k, v in sorted_mix[:3]]
        
        neighbor_desc = "None within 100m"
        if immediate_neighbors:
            neighbor_desc = ", ".join(immediate_neighbors[:3])
            
        # 3. Density & Footprints
        footprints = site_data.get('footprints', [])
        site_area = site_data.get('area', 0)
        
        scale_profile = "Small Infill" 
        if site_area > 10000: scale_profile = "Mega-Plot / Campus"
        elif site_area > 2500: scale_profile = "Medium Urban Plot"
        
        density = "Low"
        avg_height = 0
        if footprints:
            density = "High" if len(footprints) > 20 else "Medium"
            # Try to get heights
            heights = []
            for fp in footprints:
                h = fp.get('height')
                if h is not None:
                    try:
                        heights.append(float(h))
                    except (ValueError, TypeError):
                        pass
            avg_height = sum(heights) / len(heights) if heights else 0
        
        access_desc = "Not analyzed."
        if 'access_analysis' in site_data:
            acc = site_data['access_analysis']
            primary = acc.get('primary_frontage')
            service = acc.get('service_frontage')
            access_desc = ""
            if primary: access_desc += f"Primary: {primary['name']} ({primary['category']}). "
            if service: access_desc += f"Service: {service['name']} ({service['category']}). "
            for ap in acc.get('access_points', []):
                access_desc += f"\n        - Suggested: {ap['type']} via {ap.get('road_id', 'unknown')}"

        return f"""
        - Site Scale: {site_area:.0f}m2 ({scale_profile})
        - Climate Zone: {climate} (Lat: {lat:.2f})
        - Prevailing Wind: {winds} deg
        - Transport Context: {transport_desc}
        - Road Adjacency: {access_desc}
        - Neighborhood Character (Weighted by Proximity): {', '.join(top_3_mix) if top_3_mix else 'Undefined'}
        - Immediate Neighbors (<100m): {neighbor_desc}
        - Urban Density: {density} ({len(footprints)} bldgs, Avg Height: {avg_height:.1f}m)
        - Key Insight: This location is dominated by {sorted_mix[0][0] if sorted_mix else 'generic'} usage on a {scale_profile} footprint.
        """

    def analyze_context(self, site_data: Dict[str, Any], program_data: Dict[str, Any]) -> Dict[str, Any]:
        """Backward compatibility for existing calls"""
        return self.analyze_strategies(site_data, program_data)

    def _heuristic_typology_fallback(self, site_data: Dict[str, Any], templates: List[Dict[str, Any]]) -> Dict[str, Any]:
        # Basic scoring for offline mode
        res = []
        for t in templates[:5]:
            res.append({
                "template_id": t['id'],
                "score": 85,
                "reasoning": "Selected based on available site capacity and general urban fit (Offline).",
                "suitability_tags": ["general"]
            })
        return {"recommendations": res, "ai_summary": "Heuristic selection based on proximity counts."}

    def _heuristic_strategies_fallback(self, site_data: Dict[str, Any], program_data: Dict[str, Any]) -> Dict[str, Any]:
        # Return the 3 base types as a fallback
        return {
            "typology_recommendation": program_data.get('name', 'General Development'),
            "typology_reasoning": "Heuristic fallback for strategies.",
            "strategies": [
                {
                    "id": "fallback_courtyard",
                    "name": "Protected Courtyard",
                    "description": "Standard courtyard approach for noise/climate.",
                    "thought_process": ["Heuristic analysis of site noise."],
                    "archetype": "courtyard",
                    "operations": [],
                    "parameters": {"base_type": "courtyard", "coverage": 0.4, "rotation": 0, "fragmentation": 0, "setbacks": False}
                },
                {
                    "id": "fallback_stacked",
                    "name": "Solar Steps",
                    "description": "Stepped massing for daylight optimization.",
                    "thought_process": ["Heuristic analysis of sun path."],
                    "archetype": "tower",
                    "operations": [],
                    "parameters": {"base_type": "stacked", "coverage": 0.5, "rotation": 0, "fragmentation": 0.1, "setbacks": True}
                }
            ]
        }

    def generate_adjacencies(self, typology_id: str, spaces: List[Dict[str, Any]], site_context: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """
        Generates recommended adjacencies between spaces based on typology and site context.
        """
        if not self.api_key:
            return {"adjacencies": [], "summary": "Offline: No LLM API key provided for adjacency reasoning."}

        try:
            space_list_str = "\n".join([f"- {s.get('name', 'Unknown')} ({s.get('id', 'unknown')})" for s in spaces])
            site_summary = self._get_context_summary(site_context) if site_context else "No site context provided."

            prompt = f"""
            Act as a Senior Architect. Your task is to define the logical AND geometric spatial adjacencies for a {typology_id} project.
            
            PROGRAM SPACES:
            {space_list_str}
            
            SITE CONTEXT:
            {site_summary}
            
            TASK:
            1. Determine logical adjacencies (sharing a wall or door).
            2. Translate these into GEOMETRIC SEMANTICS that a massing algorithm can use.
            3. For each space, define its 'geometric_bias' (vertical and horizontal placement).
            4. Identify 'buffer' requirements.
            5. Define 'circulation_flow': How should people move? (e.g. 'central_spine', 'vertical_loops').
            
            OUTPUT JSON FORMAT:
            {{
                "adjacencies": [
                    {{
                        "source": "space_id_1",
                        "target": "space_id_2",
                        "priority": "high",
                        "reason": "Direct access required.",
                        "geometric_relation": "touching | near | distant"
                    }}
                ],
                "program_semantics": [
                    {{
                        "id": "space_id",
                        "vertical_bias": "ground | podium | middle | top | roof",
                        "horizontal_bias": "center | north | south | east | west | perimeter",
                        "view_priority": "high | medium | none",
                        "reason": "Architectural justification."
                    }}
                ],
                "buffers": [
                    {{
                        "source": "space_id_1",
                        "target": "space_id_2",
                        "min_distance_type": "far",
                        "reason": "Acoustic separation."
                    }}
                ],
                "circulation_flow": "narrative description of flow",
                "summary": "Overall spatial logic narrative."
            }}
            """
            
            result = self._make_request(prompt)
            if result:
                return result
            return {"adjacencies": [], "summary": "LLM request failed."}
            
        except Exception as e:
            print(f"[LLM Service] Adjacency generation error: {e}")
            return {"adjacencies": [], "summary": f"Error: {str(e)}"}
    
    def generate_program_from_text(self, query: str) -> Dict[str, Any]:
        """
        Generates a complete architectural program (spaces, areas) from a text description.
        """
        if not self.api_key:
            # Fallback for offline dev
            return {
                "id": "custom_" + query.lower().replace(" ", "_"),
                "name": query.title(),
                "description": "Generated offline fallback.",
                "category": "Custom",
                "color": "#888888",
                "spaces": [
                    {"id": "main_hall", "name": "Main Hall", "area_m2": 200, "count": 1, "color": "#cccccc", "category": "Core"},
                    {"id": "support", "name": "Support", "area_m2": 50, "count": 1, "color": "#999999", "category": "Service"}
                ]
            }

        try:
            prompt = f"""
            Act as an Expert Architectural Programmer.
            
            USER QUERY: "{query}"
            
            TASK:
            1. Identify the architectural typology from the query (e.g., "Cat Cafe", "Space Station", "Library").
            2. Create a detailed architectural program for this building type.
            3. Define the list of spaces required (program).
            4. Assign realistic areas (m2), colors (hex), and categories for each space.
            
            OUTPUT JSON FORMAT:
            {{
                "id": "slug_id",
                "name": "Display Name",
                "description": "Brief description of the typology.",
                "category": "Broad Category (e.g. Cultural, Residential)",
                "color": "#hexcode",
                "spaces": [
                    {{
                        "id": "space_slug",
                        "name": "Space Name",
                        "category": "Core | Service | Amenity | Public",
                        "area_m2": 100,
                        "count": 1,
                        "color": "#hexcode",
                        "description": "Short description of usage."
                    }}
                ]
            }}
            """
            
            result = self._make_request(prompt)
            if result:
                return result
            return None
            
        except Exception as e:
            print(f"[LLM Service] Program generation error: {e}")
            return None

    def batch_categorize_pois(self, poi_list: List[Dict[str, Any]]) -> Dict[str, str]:
        """
        Takes a list of POIs (with names and current types) and returns a mapping of ID to a more accurate category.
        """
        if not self.api_key or not poi_list:
            return {}

        try:
            # Format POIs for prompt
            poi_descriptions = "\n".join([f"- ID: {p['id']}, Name: {p.get('name', 'Unknown')}, Current Type: {p.get('type', 'other')}" for p in poi_list])

            prompt = f"""
            You are an Urban Data Expert. I have a list of Points of Interest (POIs) that are currently poorly categorized (mostly as 'other' or 'unknown').
            Your task is to assign each POI to one of the following canonical categories based on its name and any partial context provided.
            
            CANONICAL CATEGORIES:
            - residential: Apartments, Condos, Housing complexes, Blocks, Villas.
            - commercial: General retail, supermarkets, banks, shopping centers, ATMs, showrooms, vendors.
            - office: Corporate offices, headquarters, coworking spaces, law firms, consulting, "LTD", "INC", "CORP", "HQ".
            - hotel: Hotels, hostels, motels, guest houses, lodging, resorts, apartments for stay.
            - restaurant: Full-service dining, bistros, fast food, food courts, eateries, grills, taverns, inns (food-focused).
            - cafe: Coffee shops, bakeries, tea houses, juice bars, patisseries, dessert shops.
            - shop: Specific retail stores (clothing, electronics, pharmacy, hardware), independent merchants.
            - government: Embassies, town halls, courts, police stations, fire stations, ministries, consulates.
            - healthcare: Hospitals, clinics, pharmacies, doctors, dentists, diagnostic centers, wellness centers.
            - education: Schools, universities, colleges, libraries, research institutes, kindergartens, tuition centers.
            - leisure: Parks, gyms, sport centers, stadiums, cinemas, theaters, bars, clubs, lounges, playgrounds, gardens.
            - industrial: Factories, manufacturing, warehouses, logistics, power plants, workshops, garages.
            - tourism: Museums, galleries, monuments, sightseeing spots, historical sites, landmarks, zoo.
            - transport: Metro stations, bus stops, ferry terminals, airports, bike shares, parking lots, taxi stands.
            - other: ONLY use if the name is completely generic (e.g., "Point 123", "Building A") or the usage is genuinely unidentifiable.

            CRITICAL INSTRUCTIONS:
            - Be aggressive: If a name implies a type (e.g., "Nike" -> 'shop', "Hilton" -> 'hotel', "Goldman" -> 'office'), use that type instead of 'other'.
            - Use lowercase for types.
            - If it's a mix, pick the most dominant urban function.

            POIs TO CATEGORIZE:
            {poi_descriptions}

            TASK:
            Return a JSON object where the keys are the POI IDs and the values are the chosen category strings.
            Format: {{"id_1": "category", "id_2": "category"}}
            Only return the JSON object.
            """

            result = self._make_request(prompt)
            if result:
                 # Flatten output if AI nested it
                 if isinstance(result, dict) and 'categorization' in result:
                     return result['categorization']
                 return result
            return {}
            
        except Exception as e:
            print(f"[LLM Service] Batch categorization error: {e}")
            return {}

    def translate_poi_names(self, poi_names: List[str], target_language: str = "en") -> Dict[str, str]:
        """
        Translate a list of POI names to the target language.
        Returns a mapping of {original_name: translated_name}.
        """
        if not self.api_key or not poi_names:
            return {name: name for name in poi_names} if poi_names else {}
            
        # Deduplicate to save tokens/processing
        unique_names = list(set(poi_names))
        
        try:
            names_list = "\n".join([f"- {name}" for name in unique_names])
            
            prompt = f"""
            TASK: You are a professional translator and urban analyst. 
            Below is a list of Point of Interest (POI) names from a city. 
            Translate them into {target_language} ('{target_language}').
            
            GUIDELINES:
            1. If a name is already in {target_language}, return it as is.
            2. If a name is a proper noun (Global Brand) that is commonly used in {target_language} script (e.g. Katakana for Japanese), transliterate it.
            3. Return the results as a JSON object where keys are the original names and values are the {target_language} translations.
            4. Do NOT output anything else.
            
            NAMES TO TRANSLATE:
            {names_list}
            
            JSON OUTPUT ONLY:
            """
            
            result = self._make_request(prompt)
            if isinstance(result, dict):
                # Ensure all original names are in the mapping, fallback to original if missing
                return {name: result.get(name, name) for name in unique_names}
        except Exception as e:
            print(f"[LLM Service] POI translation error: {e}")
            
        return {name: name for name in unique_names}

    def interpret_hypothesis(
        self,
        text: str,
        site_context: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """
        Interprets a designer's free-written urban hypothesis and maps it to
        the predefined taxonomy of 55 urban factor clusters.

        Returns a structured dict consumable by the frontend urbanAnalysisStore:
        {
            "hypothesis_summary": str,
            "primary_thesis": str,
            "tags": [
                {
                    "stimulus_layer": str,
                    "tag": str,
                    "cluster_id": str,   ← injected server-side from TAG_TO_CLUSTERID
                    "weight": float,     ← 0.0 – 1.0
                    "reason": str,
                    "sub_factors": [str]
                }
            ],
            "design_goals_activated": [str],
            "causal_hypotheses": [str]
        }
        """
        if not self.api_key:
            return self._fallback_hypothesis(text)

        site_note = ""
        if site_context and (site_context.get("lat") or site_context.get("city")):
            lat = site_context.get("lat", "?")
            city = site_context.get("city", "Unknown location")
            site_note = f"\nThe designer is analysing a site in {city} (lat {lat})."

        prompt = f"""You are an expert urban analyst trained in Kevin Lynch's imageability theory,
Jan Gehl's "Life Between Buildings" methodology, and complexity-based urban systems thinking.

A designer has written the following free-text description of an urban place or situation:
---
{text}
---{site_note}

Your task is to analyse this description and identify which urban factors from the taxonomy below
are most relevant, and how strongly they are implicated (weight 0.0 to 1.0).

## Urban Factor Taxonomy
Match each relevant factor using its *exact* Tag Name from the list below.

STIMULUS LAYER: Urban Features
- Tags: Street Structure, Building Morphology, Public Space Elements, Materiality & Surfaces,
        Signage & Info, Lighting Environment, Vegetation & Landscape, Urban Infrastructure

STIMULUS LAYER: Mobility
- Tags: Movement Volume, Movement Type, Transport Infrastructure, Accessibility,
        Travel Behavior, Temporal Patterns, Goods & Logistics, Friction / Barriers

STIMULUS LAYER: Environmental Conditions
- Tags: Terrain, Solar Conditions, Wind, Water, Microclimate, Vegetation, Environmental Risk

STIMULUS LAYER: Demographics
- Tags: Population, Age, Household, Economics, Education, Migration, Social Class

STIMULUS LAYER: Culture
- Tags: Food Culture, Social Interaction, Rituals & Traditions, Informal Economies,
        Identity & Expression, Leisure & Entertainment, Community Structure, Cultural Institutions

STIMULUS LAYER: Sustainability
- Tags: Energy Systems, Water Systems, Climate Response, Material Lifecycle, Urban Ecology,
        Waste Systems, Resource Efficiency, Environmental Resilience

STIMULUS LAYER: Stakeholders
- Tags: Government & Agencies, Investors & Developers, Local Community, Businesses,
        Cultural Institutions (Stakeholders), NGOs & Advocacy, Contractors & Advisors

## Valid Design Goals (choose only from this list)
Spatial Character, Architectural Form, Public Realm Design, Environmental Comfort,
Legibility of the City, Building Placement, Ground Floor Programs, Public Space Design,
Density Placement, Safety & Calming, Climate Adaptation, Resilience Planning,
Topographic Massing, Public Space Comfort, Housing Typology, Program Distribution,
Mobility Planning, Economic Activity, Density Strategy, Identity & Expression,
Profitability Potential, Project Approval Risk, Participatory Design,
Economic Vibrancy, Sustainability Integration

## Output Format (JSON only, no explanation)
Return EXACTLY this JSON structure — include only tags with weight > 0.05:

{{
  "hypothesis_summary": "One-sentence synthesis of what the designer is describing",
  "primary_thesis": "The core urban design conclusion implied by the text (2 sentences max)",
  "detected_location": {{
    "name": "Specific location match (e.g. 'Shibuya', 'Camden', 'Central Park')",
    "type": "neighborhood | city | specific | landmark",
    "confidence": 0.0-1.0
  }},
  "tags": [
    {{
      "stimulus_layer": "Urban Features",
      "tag": "Building Morphology",
      "weight": 0.95,
      "reason": "Short, permeable buildings at ground level are key to the street life described",
      "sub_factors": ["Building Height", "GF Transparency", "Entrance Frequency"]
    }}
  ],
  "design_goals_activated": ["Public Space Design", "Ground Floor Programs"],
  "causal_hypotheses": [
    "Short buildings → higher GF transparency → more pedestrian circulation → commercial vibrancy"
  ]
}}

Order tags by descending weight. If NO location or neighborhood is mentioned, set "detected_location" to null. Output raw JSON only.
"""
        result = self._make_request(prompt)
        if not result:
            return self._fallback_hypothesis(text)

        # NEW: Geocode detected location if coordinates are missing
        detected_loc = result.get("detected_location")
        if detected_loc and detected_loc.get("name") and not (detected_loc.get("lat") and detected_loc.get("lng")):
            proximity_str = None
            if site_context and site_context.get("lng") is not None and site_context.get("lat") is not None:
                proximity_str = f"{site_context['lng']},{site_context['lat']}"
            coords = geocoding_service.geocode(detected_loc["name"], proximity=proximity_str)
            if coords:
                detected_loc["lat"] = coords["lat"]
                detected_loc["lng"] = coords["lng"]
                if "bbox" in coords:
                    detected_loc["bbox"] = coords["bbox"]
                if "place_type" in coords:
                    detected_loc["place_type"] = coords["place_type"]
                print(f"[LLM Service] Geocoded '{detected_loc['name']}' to {coords}")

        # Server-side: resolve tag labels → cluster_ids using the lookup table
        from llm_service import TAG_TO_CLUSTERID
        for tag_item in result.get("tags", []):
            tag_label = tag_item.get("tag", "")
            tag_item["cluster_id"] = TAG_TO_CLUSTERID.get(tag_label, "")

        # Prune any unrecognised tags (cluster_id resolved to empty string)
        result["tags"] = [t for t in result.get("tags", []) if t.get("cluster_id")]

        return result

    def _fallback_hypothesis(self, text: str) -> Dict[str, Any]:
        """Offline / no-key fallback — returns a neutral, equally-weighted skeleton."""
        return {
            "hypothesis_summary": "Offline mode: hypothesis not interpreted.",
            "primary_thesis": "Connect to DeepSeek API to enable semantic analysis.",
            "tags": [
                {
                    "stimulus_layer": "Urban Features",
                    "tag": "Public Space Elements",
                    "cluster_id": "uf_pub",
                    "weight": 0.5,
                    "reason": "Default fallback weight.",
                    "sub_factors": [],
                }
            ],
            "design_goals_activated": ["Public Space Design"],
            "causal_hypotheses": ["No causal chains available without LLM."],
        }

    def generate_place_identity(self, context: Dict[str, Any]) -> Dict[str, Any]:

        """
        Synthesizes a "Sense of Place" based on Kevin Lynch's 5 elements.
        Context includes: SegFormer typology, POI density, Road network, Map elements.
        """
        if not self.api_key:
            return {
                "summary": "Offline: Place Identity requires LLM.",
                "elements": {"paths": [], "edges": [], "districts": [], "nodes": [], "landmarks": []},
                "lynch_analysis": "Simulation: Dense urban fabric with commercial activity."
            }
            
        try:
            prompt = f"""
            Act as an Urban Theorist inspired by Kevin Lynch ("The Image of the City").
            Analyze the provided urban data to synthesize the "Place Identity" or "Imageability" of this location.
            
            DATA CONTEXT:
            - Typology (Visual): {context.get('typology', {})}
            - Visual Composition: {context.get('class_percentages', {})}
            - POI Mix (Function): {context.get('poi_clusters', {})}
            - Road Network: {context.get('transport', {})}
            - Structure: {context.get('structure', {})}
            
            TASK:
            1. Deconstruct the site into Lynch's 5 Elements:
               - PATHS: Streets, sidewalks, transit lines impacting movement.
               - EDGES: Barriers, boundaries, walls, water fronts, breaks in texture.
               - DISTRICTS: Areas of common character (e.g. "Commercial Core" vs "Quiet Residential").
               - NODES: Strategic spots, junctions, concentrations of activity (POI clusters).
               - LANDMARKS: Reference points (Tall buildings, distinct signs, unique features).
               
            2. Synthesize a "Narrative of Place":
               - How would a pedestrian experience this space?
               - Is it legible? Is it crowded? Is it a "passing through" space or a "dwelling" space?
               
            3. Rate "Walkability" and "Vibrancy" (0-10) with reasoning.
            
            OUTPUT JSON FORMAT:
            {{
                "narrative": "A vivid 2-3 sentence summary of the site's character.",
                "lynch_elements": {{
                    "paths": ["Description of main path", "Secondary path"],
                    "edges": ["Description of edge"],
                    "districts": ["Identify the district character"],
                    "nodes": ["Key activity node"],
                    "landmarks": ["Potential landmark"]
                }},
                "metrics": {{
                    "imageability": 8,
                    "vibrancy": 7,
                    "walkability": 6
                }},
                "strategic_insight": "One suggestion to improve the sense of place."
            }}
            """
            
            result = self._make_request(prompt)
            if result:
                return result
            return {"summary": "Analysis failed.", "elements": {}}
            
        except Exception as e:
            print(f"[LLM Service] Place Identity error: {e}")
            return {}


    def synthesise_node_weight(self, factor: str, hypothesis: str, related_weights: Dict[str, float]) -> Dict[str, Any]:
        """
        D4: On-demand synthetic weight for a CLD node when no analysis model is installed.
        Uses the hypothesis text and related fused weights to reason about the factor.
        """
        if not self.api_key:
            return {"synthetic_weight": 0.4, "reasoning": "No API key — heuristic default weight applied."}

        related_summary = ", ".join([f"{k}: {v:.2f}" for k, v in list(related_weights.items())[:8]]) or "none"

        prompt = f"""You are L.U.C.A. — the Laboratory for Urban Conditions Analysis engine.
A designer has described their site as follows:
"{hypothesis}"

They are asking you to estimate the importance of the urban factor: "{factor}"
The following related factors are already weighted: {related_summary}

Based on the hypothesis, the site context implied, and how this factor typically behaves
relative to the known weights, estimate a weight between 0.0 and 1.0 for "{factor}".

Reply in this EXACT JSON format only:
{{
  "synthetic_weight": 0.65,
  "reasoning": "One sentence explaining why this weight was chosen."
}}"""

        try:
            response = self._make_request(prompt)
            if response and "synthetic_weight" in response:
                return response
            return {"synthetic_weight": 0.4, "reasoning": "Fallback estimate — LLM parse error."}
        except Exception as e:
            print(f"[L.U.C.A.] Synthesis error: {e}")
            return {"synthetic_weight": 0.4, "reasoning": f"Error: {str(e)}"}




# ─── Urban Hypothesis Taxonomy ────────────────────────────────────────────────
#
# Maps the human-readable tag labels (used in prompts) back to the cluster IDs
# in the frontend stimuli data files.  The 7 stimulus layers × their clusters.
#
TAG_TO_CLUSTERID: dict[str, str] = {
    # Urban Features
    "Street Structure":       "uf_street",
    "Building Morphology":    "uf_bldg",
    "Public Space Elements":  "uf_pub",
    "Materiality & Surfaces": "uf_mat",
    "Signage & Info":         "uf_sign",
    "Lighting Environment":   "uf_light",
    "Vegetation & Landscape": "uf_land",
    "Urban Infrastructure":   "uf_infra",
    # Mobility
    "Movement Volume":        "m_volume",
    "Movement Type":          "m_type",
    "Transport Infrastructure": "m_infra",
    "Accessibility":          "m_access",
    "Travel Behavior":        "m_behavior",
    "Temporal Patterns":      "m_temporal",
    "Goods & Logistics":      "m_logistics",
    "Friction / Barriers":    "m_friction",
    # Environmental Conditions
    "Terrain":                "terrain",
    "Solar Conditions":       "solar",
    "Wind":                   "wind",
    "Water":                  "water",
    "Microclimate":           "microclimate",
    "Vegetation":             "vegetation",
    "Environmental Risk":     "risk",
    # Demographics
    "Population":             "population",
    "Age":                    "age",
    "Household":              "household",
    "Economics":              "economics",
    "Education":              "education",
    "Migration":              "migration",
    "Social Class":           "class",
    # Culture
    "Food Culture":           "c_food",
    "Social Interaction":     "c_social",
    "Rituals & Traditions":   "c_rituals",
    "Informal Economies":     "c_informal",
    "Identity & Expression":  "c_identity",
    "Leisure & Entertainment": "c_leisure",
    "Community Structure":    "c_community",
    "Cultural Institutions":  "c_inst",
    # Sustainability
    "Energy Systems":         "s_energy",
    "Water Systems":          "s_water",
    "Climate Response":       "s_climate",
    "Material Lifecycle":     "s_material",
    "Urban Ecology":          "s_ecol",
    "Waste Systems":          "s_waste",
    "Resource Efficiency":    "s_resource",
    "Environmental Resilience": "s_resil",
    # Stakeholders
    "Government & Agencies":  "sh_gov",
    "Investors & Developers": "sh_inv",
    "Local Community":        "sh_com",
    "Businesses":             "sh_biz",
    "Cultural Institutions (Stakeholders)": "sh_cult",
    "NGOs & Advocacy":        "sh_ngo",
    "Contractors & Advisors": "sh_con",
}

CLUSTERID_TO_TAG: dict[str, str] = {v: k for k, v in TAG_TO_CLUSTERID.items()}

# All valid design goals (union of all stimulus layer goalConfigs)
ALL_DESIGN_GOALS: list[str] = [
    # Urban Features
    "Spatial Character", "Architectural Form", "Public Realm Design",
    "Environmental Comfort", "Legibility of the City",
    # Mobility
    "Building Placement", "Ground Floor Programs", "Public Space Design",
    "Density Placement", "Safety & Calming",
    # Environmental
    "Climate Adaptation", "Resilience Planning", "Topographic Massing",
    "Public Space Comfort",
    # Demographics
    "Housing Typology", "Program Distribution", "Mobility Planning",
    "Economic Activity", "Density Strategy",
    # Culture
    "Identity & Expression",
    # Sustainability
    "Environmental Comfort",
    # Stakeholders
    "Profitability Potential", "Project Approval Risk", "Participatory Design",
    "Economic Vibrancy", "Sustainability Integration",
]


llm_service = LLMService()

