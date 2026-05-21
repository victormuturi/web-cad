from duckduckgo_search import DDGS
import json
with DDGS() as ddgs:
    results = list(ddgs.text("Thai Hut Somerville MA website", max_results=1))
    print(json.dumps(results))
