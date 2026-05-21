"""
modules/retail_storefront/module.py
====================================
WebCAD — Retail Storefront Analysis Module (Placeholder).

Structure matches active modules (color_analysis, porosity).
Returns a standardized placeholder response so the frontend
pill + run UI can render correctly without errors.

Full implementation: SAM 3 object detection for storefront elements
(windows, doors, signage bounding boxes) + Mask2Former for semantic
classification of ground-floor activation.
"""

import json
from typing import Generator


def run(payload: dict) -> Generator[str, None, None]:
    """
    Placeholder run() generator.
    Yields progress events in the same NDJSON format as active modules.
    """
    yield json.dumps({
        "event": "progress",
        "message": "Retail Storefront Analysis is coming soon.",
        "status": "placeholder",
        "module_id": "retail_storefront",
    })
    yield json.dumps({
        "event": "done",
        "status": "coming_soon",
        "message": "This module is under active development.",
        "geojson": {
            "type": "FeatureCollection",
            "features": [],
            "properties": {
                "module_id": "retail_storefront",
                "status": "placeholder",
            }
        }
    })
