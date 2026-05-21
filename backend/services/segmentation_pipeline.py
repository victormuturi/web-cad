"""
services/segmentation_pipeline.py
──────────────────────────────────
Thin wrapper around panoptic_service.run_inference().

Responsibility: run Mask2Former on a raw b64 image and return ONLY the
visual mask overlay (masked_b64) plus the raw inference data needed by
downstream modules (panoptic_seg, segments_info, img_np).

It does NOT compute vibrancy, color palettes, signage dissonance, or any
domain-specific features. Those belong to module-level engines like
ColorCapitalEngine.
"""

import base64
import io
import numpy as np
import cv2
from typing import Dict, Any


class SegmentationPipeline:
    """
    Module-agnostic segmentation service.
    Uses panoptic_service as the shared model loader (singleton) to avoid
    loading Mask2Former more than once across different analysis modules.
    """

    _EXCLUDE_FOR_COLOR = {"sky", "road", "sidewalk"}
    
    # Global deterministic palette for Mask2Former classes
    _CLASS_PALETTE = {
        "building": [31, 119, 180],
        "window": [174, 199, 232],
        "door": [255, 127, 14],
        "wall": [127, 127, 127],
        "fence": [199, 199, 199],
        "sky": [23, 190, 207],
        "vegetation": [44, 160, 44],
        "road": [148, 103, 189],
        "sidewalk": [227, 119, 194],
        "vehicle": [214, 39, 40],
        "person": [255, 152, 150],
        "signage": [255, 187, 120],
        "street_furniture": [140, 86, 75],
        "awning": [196, 156, 148],
        "other": [200, 200, 200]
    }

    def segment(self, image_b64: str, analysis_mode: str = "color") -> Dict[str, Any]:
        """
        Run segmentation on a single base64 image.
        
        analysis_mode: "color" or "porosity" — both use Mask2Former (ADE20K).
        ADE20K includes: window, door, wall, building, sky, road, sidewalk, fence, vegetation.
        These are the exact classes needed for ground-floor porosity analysis.
        """
        from panoptic_service import panoptic_service

        # Both modes use Mask2Former (ADE20K): it includes window, door, wall, building, sky, sidewalk.
        # YOLOv8 (COCO) was previously used for porosity but has NO architectural classes — it detects
        # cars, people, etc. — useless for facade/ground-floor analysis. Mask2Former is the right tool.
        print(f"[SegmentationPipeline] Running Mask2Former inference (mode={analysis_mode})...")
        raw = panoptic_service.run_inference(image_b64)

        panoptic_seg: np.ndarray = raw["panoptic_seg"]
        segments_info: list = raw["segments_info"]
        img_np: np.ndarray = raw["img_np"]
        h, w = raw["h"], raw["w"]

        # Build colored instance overlay
        overlay = np.zeros((h, w, 3), dtype=np.uint8)

        # Map labels to canonical categories
        for info in segments_info:
            class_name = info.get("class_name")
            if not class_name:
                # Direct fallback for ADE20K to ensure critical porosity elements are never missed
                ADE20K_FALLBACK = {
                    1: "building", 3: "sky", 4: "tree", 5: "vegetation", 6: "road", 
                    9: "windowpane", 11: "sidewalk", 12: "person", 14: "door", 20: "car", 
                    43: "signboard", 48: "skyscraper", 85: "awning", 115: "pole"
                }
                label_id = info.get("label_id")
                if label_id in ADE20K_FALLBACK:
                    class_name = ADE20K_FALLBACK[label_id]
                else:
                    try:
                        from transformers import AutoConfig
                        config = AutoConfig.from_pretrained(panoptic_service.model_name)
                        class_name = config.id2label.get(label_id, "other").lower()
                    except:
                        class_name = "other"

            canonical = _canonical_category(class_name.lower())
            info["canonical_label"] = canonical

            # Compute pixel mask for ALL segments — porosity analysis needs real pixel counts
            mask = (panoptic_seg == info["id"])
            info["pixel_count"] = int(np.sum(mask))
            info["total_pixels"] = h * w

            # Masking out based on mode (color only — porosity uses all classes)
            if analysis_mode == "color" and canonical in self._EXCLUDE_FOR_COLOR:
                continue

            # Deterministic color mapping — reuse computed mask
            color = self._CLASS_PALETTE.get(canonical, self._CLASS_PALETTE["other"])
            overlay[mask] = color

        _, buf = cv2.imencode(".png", cv2.cvtColor(overlay, cv2.COLOR_RGB2BGR))
        masked_b64 = "data:image/png;base64," + base64.b64encode(buf).decode()

        print(f"[SegmentationPipeline] Done. {len(segments_info)} segments found.")
        return {
            "masked_b64": masked_b64,
            "panoptic_seg": panoptic_seg,
            "segments_info": segments_info,
            "img_np": img_np,
            "h": h,
            "w": w,
        }


# ── Helpers ───────────────────────────────────────────────────────────────────

def _canonical_category(class_name_lower: str) -> str:
    if "window" in class_name_lower or "glass" in class_name_lower:
        return "window"
    if "door" in class_name_lower:
        return "door"
    if "awning" in class_name_lower or "canopy" in class_name_lower:
        return "awning"
    if "bench" in class_name_lower or "pole" in class_name_lower or "light" in class_name_lower or "trash" in class_name_lower:
        return "street_furniture"
    if "building" in class_name_lower or "skyscraper" in class_name_lower or "house" in class_name_lower:
        return "building"
    if "wall" in class_name_lower:
        return "wall"
    if "fence" in class_name_lower:
        return "fence"
    if "sky" in class_name_lower:
        return "sky"
    if "tree" in class_name_lower or "plant" in class_name_lower or "grass" in class_name_lower or "vegetation" in class_name_lower:
        return "vegetation"
    if "road" in class_name_lower or "street" in class_name_lower:
        return "road"
    if "sidewalk" in class_name_lower or "pavement" in class_name_lower:
        return "sidewalk"
    if "car" in class_name_lower or "truck" in class_name_lower or "bus" in class_name_lower or "vehicle" in class_name_lower:
        return "vehicle"
    if "person" in class_name_lower or "pedestrian" in class_name_lower:
        return "person"
    if "sign" in class_name_lower or "billboard" in class_name_lower:
        return "signage"
    return "other"


# Singleton
segmentation_pipeline = SegmentationPipeline()
