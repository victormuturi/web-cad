def generate_explanation(zone_data):
    """
    Generates a natural language explanation for why a zone was recommended.
    Uses a local LLM or a simple template-based approach if no LLM is available.
    """
    # Template-based fallback
    score = zone_data.get('score', 0)
    town = zone_data.get('nearest_town', 'Unknown')
    dist = zone_data.get('distance_to_town_km', 0)
    
    explanation = f"Zone near {town} (approx. {dist:.1f}km away) is recommended with a score of {score:.1f}. "
    
    if score > 80:
        explanation += "It shows excellent connectivity and terrain suitability."
    elif score > 60:
        explanation += "It supports good operational requirements but may need minor infrastructure upgrades."
    else:
        explanation += "It is a viable option but has significant constraints to address."
        
    # TODO: Integrate real LLM here (e.g., using Ollama API or HuggingFace)
    # response = requests.post("http://localhost:11434/api/generate", json={...})
    
    return explanation
