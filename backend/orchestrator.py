"""
orchestrator.py — Module-socket aware query orchestrator.

Instead of hardcoding modules in the LLM prompt, this file:
  1. Scans backend/modules/*/manifest.json at startup.
  2. Builds the module description block dynamically.
  3. Re-scans on every request (cheap, ~1ms) so new modules are immediately live
     without a server restart.

To register a new module: drop a manifest.json in backend/modules/<id>/
"""

import json
from pathlib import Path
from llm_service import LLMService

MODULES_DIR = Path(__file__).parent / "modules"


def load_module_manifests() -> list[dict]:
    """Scan modules/ directory and return all valid manifests."""
    manifests = []
    if not MODULES_DIR.exists():
        return manifests
    for manifest_path in sorted(MODULES_DIR.glob("*/manifest.json")):
        try:
            with open(manifest_path) as f:
                data = json.load(f)
            # Required fields
            if data.get("id") and data.get("name") and data.get("keywords"):
                manifests.append(data)
        except Exception as e:
            print(f"[Orchestrator] Could not load manifest {manifest_path}: {e}")
    return manifests


def build_module_prompt_block(manifests: list[dict]) -> str:
    """Turn a list of manifests into a readable LLM instruction block."""
    if not manifests:
        return "No installed modules available."
    lines = []
    for m in manifests:
        kw = ", ".join(m.get("keywords", [])[:8])  # limit to keep prompt tight
        lines.append(f"  * '{m['id']}' — {m['name']}: use when user mentions [{kw}]")
    return "\n".join(lines)


class Orchestrator:
    def __init__(self):
        self.llm = LLMService()

    def analyze_query(self, text: str, site_context: dict = None) -> dict:
        """
        Decides which visualization module to activate based on user input.
        Module list is sourced dynamically from manifest files — no manual edits required.
        """
        manifests = load_module_manifests()
        module_block = build_module_prompt_block(manifests)
        module_ids = [m["id"] for m in manifests] + ["concise_graph", "geographic_ai_visualization"]

        prompt = f"""
        Analyze the following user query about urban design to determine its complexity and tone.
        Based on this, recommend which visualization modules to activate in the UI.

        QUERY: "{text}"

        RULES:
        - Complexity: 'simple' (1-2 factors), 'medium' (3-4 factors), or 'complex' (multi-factor/spatial).
        - Tone: 'exploratory' (what-if scenarios) or 'analytical' (data-driven/measuring).
        - Always include 'concise_graph' for causal reasoning.
        - Use 'geographic_ai_visualization' for complex spatial queries.
        - Additional installed analytical modules (select ALL that apply based on keywords):
{module_block}

        OUTPUT EXACT JSON — active_modules must be a JSON array of strings from this list: {module_ids}
        {{
            "complexity": "simple|medium|complex",
            "tone": "exploratory|analytical",
            "active_modules": ["concise_graph"],
            "reasoning": "brief explanation"
        }}
        """

        try:
            res = self.llm._make_request(prompt)
            if res:
                if isinstance(res.get("active_modules"), str):
                    res["active_modules"] = [res["active_modules"]]
                # Validate: only allow known module IDs
                known = set(module_ids)
                res["active_modules"] = [m for m in res.get("active_modules", []) if m in known]
                if not res["active_modules"]:
                    res["active_modules"] = ["concise_graph"]
                return res
        except Exception as e:
            print(f"[Orchestrator] LLM Error: {e}")

        return {
            "complexity": "simple",
            "tone": "exploratory",
            "active_modules": ["concise_graph"],
            "reasoning": "Fallback orchestrator assignment",
        }

    def list_modules(self) -> list[dict]:
        """Returns all registered module manifests for the /analysis/modules/registry endpoint."""
        return load_module_manifests()


orchestrator = Orchestrator()
