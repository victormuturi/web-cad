import os
import sys
import json
import asyncio
import time

# Ensure we can import from backend
sys.path.append(os.path.join(os.path.dirname(__file__), '..'))

from llm_service import LLMService

def extract_unique_names(geojson_path):
    with open(geojson_path, 'r', encoding='utf-8') as f:
        data = json.load(f)
        
    unique_names = set()
    for feat in data.get('features', []):
        name = feat.get('properties', {}).get('name')
        if name and name != 'Unknown':
            unique_names.add(name)
            
    return list(unique_names)

def process_batch(llm: LLMService, batch: list):
    prompt = f"""
    You are an urban data classifier. I will provide a list of business names.
    Return a JSON object with a single key "chains" whose value is a list of strings containing ONLY the names from the input list that are recognizable regional, national, or global corporate chains/franchises. 
    Exclude independent mom-and-pop shops, generic names, and unidentifiable entities.
    
    NAMES:
    {json.dumps(batch)}
    
    OUTPUT JSON FORMAT:
    {{
        "chains": ["Chain Name 1", "Chain Name 2"]
    }}
    """
    
    res = llm._make_request(prompt)
    if res and "chains" in res:
        return res["chains"]
    return []

def main():
    geojson_path = os.path.join(os.path.dirname(__file__), '..', 'data', 'boston_pois.geojson')
    out_path = os.path.join(os.path.dirname(__file__), '..', 'data', 'known_chains_boston.json')
    
    print("Extracting unique names...")
    unique_names = extract_unique_names(geojson_path)
    print(f"Found {len(unique_names)} unique names.")
    
    # For testing/demo, let's just process the top 500 or so to show it works, or we can process all if needed.
    # To save time and test, let's limit it if it's huge, but deepseek is fast.
    llm = LLMService()
    if not llm.api_key:
        print("ERROR: DEEPSEEK_API_KEY not found. Please add to .env")
        return
        
    batch_size = 400
    all_chains = set()
    
    print(f"Starting LLM batch processing ({len(unique_names) // batch_size + 1} batches)...")
    for i in range(0, len(unique_names), batch_size):
        batch = unique_names[i:i+batch_size]
        print(f"Processing batch {i//batch_size + 1}...")
        chains = process_batch(llm, batch)
        all_chains.update(chains)
        time.sleep(1) # tiny rate limit buffer
        
    # Save the dictionary
    print(f"Identified {len(all_chains)} corporate chains.")
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(list(all_chains), f, indent=2)
        
    print(f"Saved known chains to {out_path}")

if __name__ == "__main__":
    main()
