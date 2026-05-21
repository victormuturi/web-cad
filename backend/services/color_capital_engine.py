"""
services/color_capital_engine.py
──────────────────────────────────
Color Capital Analysis feature extraction engine.

Responsibility: given the raw outputs from SegmentationPipeline, compute
ALL Color Capital Analysis-specific metrics:
  - Per-category dominant color palettes (K-Means)
  - Vibrancy scores and vibrancy matrix
  - Signage dissonance and density
  - Overall scene palette (sky/road excluded)
  - Research visualization maps (vibrancy, hue, palette overlays)
  - Category pixel masks (for frontend color mask overlay)

This engine has NO knowledge of walksheds, POI geography, CSV exports, or
PDF structure. It is purely a color feature extractor that any module
wishing to do colorimetric analysis can compose.
"""

import base64
import colorsys
import cv2
import io
import numpy as np
from typing import Any, Dict, List, Optional
from sklearn.cluster import MiniBatchKMeans


class ColorCapitalEngine:
    """
    Module-level color feature extractor for the Color Capital Analysis pipeline.
    Consumes the output of SegmentationPipeline and returns the full `colors` +
    `stats` dict that the frontend and exports expect.
    """

    _EXCLUDE_FROM_ANALYSIS = {"sky", "road"}
    _TRACKED_CATEGORIES = ["building", "vegetation", "signage", "vehicle", "sidewalk", "person"]

    def extract_features(self, seg_result: Dict[str, Any]) -> Dict[str, Any]:
        """
        Run all Color Capital feature extraction on a segmented image.

        Args:
            seg_result: output of SegmentationPipeline.segment()
                        { panoptic_seg, segments_info, img_np, h, w, masked_b64 }

        Returns:
            {
                "colors": dict,       — per-category color data
                "stats": dict,        — global stats (vibrancy_score, resolution)
                "category_masks": dict, — per-category b64 PNG masks
                "masked_b64": str,    — original overlay from SegmentationPipeline
            }
        """
        panoptic_seg: np.ndarray = seg_result["panoptic_seg"]
        segments_info: list = seg_result["segments_info"]
        img_np: np.ndarray = seg_result["img_np"]
        h, w = seg_result["h"], seg_result["w"]
        masked_b64: str = seg_result["masked_b64"]
        total_pixels = h * w

        # ── Load model config for class labels ────────────────────────────────
        try:
            from panoptic_service import panoptic_service
            from transformers import AutoConfig
            config = AutoConfig.from_pretrained(panoptic_service.model_name)
        except Exception:
            config = None

        # ── First pass: classify segments ─────────────────────────────────────
        instances: List[Dict] = []
        colors_dict: Dict[str, Any] = {}
        analysis_mask = np.ones((h, w), dtype=bool)   # excludes sky + road

        for info in segments_info:
            segment_id = info["id"]
            class_id = info["label_id"]

            if config and hasattr(config, "id2label"):
                full_class_name = config.id2label.get(class_id, f"Class {class_id}")
            else:
                full_class_name = f"Object {class_id}"

            canonical = _canonical_category(full_class_name.lower())
            mask = (panoptic_seg == segment_id)

            if canonical in self._EXCLUDE_FROM_ANALYSIS:
                analysis_mask[mask] = False
                continue

            pixel_count = int(np.sum(mask))
            spatial_weight_pct = float((pixel_count / total_pixels) * 100)
            if spatial_weight_pct < 0.05:
                continue

            dom_colors = self._get_dominant_colors(img_np, mask)
            instance_id = f"{full_class_name}_{segment_id}"
            instances.append({
                "id": instance_id,
                "class": full_class_name,
                "canonical": canonical,
                "is_thing": info.get("is_thing", False),
                "spatial_weight_pct": spatial_weight_pct,
                "dominant_colors": dom_colors,
            })

            if canonical != "other":
                if canonical not in colors_dict:
                    colors_dict[canonical] = {"dominant_colors": [], "spatial_weight": 0, "instances": []}
                colors_dict[canonical]["spatial_weight"] += spatial_weight_pct
                colors_dict[canonical]["instances"].append({
                    "id": instance_id,
                    "dominant_colors": dom_colors,
                    "weight": spatial_weight_pct,
                })
            else:
                colors_dict[instance_id] = {
                    "dominant_colors": dom_colors,
                    "spatial_weight": spatial_weight_pct,
                }

        # ── Second pass: vibrancy + signage dissonance per category ───────────
        _vibrancy_scores: Dict[str, float] = {}

        for cat in list(colors_dict.keys()):
            entry = colors_dict[cat]
            if not isinstance(entry, dict) or "instances" not in entry:
                continue

            # Pick best representative dominant colors
            best_inst = max(entry["instances"], key=lambda x: x["weight"])
            entry["dominant_colors"] = best_inst["dominant_colors"]

            # Build category mask
            cat_mask = np.zeros((h, w), dtype=bool)
            for inst in instances:
                if inst["canonical"] == cat:
                    seg_id = int(inst["id"].split("_")[-1])
                    cat_mask |= (panoptic_seg == seg_id)

            if not np.any(cat_mask):
                continue

            cat_pixels = img_np[cat_mask]
            mean_rgb = np.mean(cat_pixels, axis=0)
            h_val, s_val, l_val = colorsys.rgb_to_hls(mean_rgb[0], mean_rgb[1], mean_rgb[2])
            pixel_vibrancy = np.max(cat_pixels, axis=1) - np.min(cat_pixels, axis=1)
            avg_vibrancy = float(np.mean(pixel_vibrancy))
            _vibrancy_scores[cat] = avg_vibrancy

            entry.update({
                "hsv": [float(h_val), float(s_val), float(l_val)],
                "chroma": float(s_val * l_val),
                "vibrancy_score": avg_vibrancy,
            })

            # ── Signage-specific: dissonance + density ─────────────────────
            if cat == "signage":
                mask_uint8 = cat_mask.astype(np.uint8) * 255
                num_labels, labels_img, stats_cv, _ = cv2.connectedComponentsWithStats(
                    mask_uint8, connectivity=8
                )
                valid_signs = []
                for label_id in range(1, num_labels):
                    area = stats_cv[label_id, cv2.CC_STAT_AREA]
                    if area >= 50:
                        sign_mask = (labels_img == label_id)
                        sign_pixels = img_np[sign_mask]
                        if len(sign_pixels) > 0:
                            valid_signs.append(np.mean(sign_pixels, axis=0))

                density_count = len(valid_signs)
                dissonance_score = 0.0
                if density_count > 1:
                    distances = [
                        np.linalg.norm(valid_signs[k1] - valid_signs[k2])
                        for k1 in range(density_count)
                        for k2 in range(k1 + 1, density_count)
                    ]
                    avg_dist = float(np.mean(distances))
                    dissonance_score = min(100.0, (avg_dist / 1.7320508) * 100.0)

                entry["signage_density"] = density_count
                entry["visual_dissonance"] = float(round(dissonance_score, 2))

        # ── Vibrancy matrix ────────────────────────────────────────────────────
        vibrancy_matrix = []
        if _vibrancy_scores:
            max_v = max(_vibrancy_scores.values()) or 1.0
            min_v = min(_vibrancy_scores.values())
            v_range = max(max_v - min_v, 1e-6)
            for rank, (cat_lbl, score) in enumerate(
                sorted(_vibrancy_scores.items(), key=lambda x: x[1], reverse=True)
            ):
                vibrancy_matrix.append({
                    "label": cat_lbl,
                    "vibrancy_score": round(score, 4),
                    "vibrancy_rank": round((score - min_v) / v_range, 4),
                    "rank": rank,
                })
        colors_dict["vibrancy_matrix"] = vibrancy_matrix

        # ── Overall palette (analysis_mask excludes sky/road) ──────────────────
        if not np.any(analysis_mask):
            analysis_mask = np.ones((h, w), dtype=bool)
        overall_palette = self._get_dominant_colors(img_np, analysis_mask.astype(np.uint8), n_colors=5)
        colors_dict["overall_palette"] = overall_palette

        # ── Research maps ──────────────────────────────────────────────────────
        colors_dict["_research_maps"] = self._generate_research_maps(img_np, analysis_mask)

        # ── Category pixel masks ───────────────────────────────────────────────
        category_masks: Dict[str, str] = {}
        for cat in self._TRACKED_CATEGORIES:
            cat_mask = np.zeros((h, w), dtype=np.uint8)
            for inst in instances:
                if inst["canonical"] == cat:
                    seg_id = int(inst["id"].split("_")[-1])
                    cat_mask[panoptic_seg == seg_id] = 255
            if np.any(cat_mask):
                _, buf = cv2.imencode(".png", cat_mask)
                category_masks[cat] = "data:image/png;base64," + base64.b64encode(buf).decode()

        # ── Global stats ───────────────────────────────────────────────────────
        global_vibrancy = float(np.mean(np.max(img_np, axis=2) - np.min(img_np, axis=2)))
        stats = {
            "total_instances": len(instances),
            "analyzed_resolution": f"{w}x{h}",
            "vibrancy_score": global_vibrancy,
        }

        return {
            "instances": sorted(instances, key=lambda x: x["spatial_weight_pct"], reverse=True),
            "colors": colors_dict,
            "stats": stats,
            "category_masks": category_masks,
            "masked_b64": masked_b64,
        }

    # ── Private helpers ────────────────────────────────────────────────────────

    def _get_dominant_colors(
        self, img_np: np.ndarray, mask, n_colors: int = 3
    ) -> List[Dict[str, Any]]:
        pixels = img_np[mask > 0]
        if len(pixels) < 10:
            return []
        if len(pixels) > 5000:
            indices = np.random.choice(len(pixels), 5000, replace=False)
            pixels = pixels[indices]
        try:
            n_clusters = min(n_colors, len(np.unique(pixels, axis=0)))
            kmeans = MiniBatchKMeans(n_clusters=n_clusters, random_state=42, n_init=1, batch_size=256)
            labels = kmeans.fit_predict(pixels)
            counts = np.bincount(labels)
            centers = kmeans.cluster_centers_
            total = np.sum(counts)
            color_data = []
            for i in range(len(centers)):
                r, g, b = centers[i]
                weight = float(counts[i] / total)
                h_v, l_v, s_v = colorsys.rgb_to_hls(float(r), float(g), float(b))
                vibrancy = float(s_v * (1.0 - abs(2.0 * l_v - 1.0)) * 100)
                hex_color = "#{:02x}{:02x}{:02x}".format(int(r * 255), int(g * 255), int(b * 255))
                color_data.append({"hex": hex_color, "weight": weight, "vibrancy": vibrancy, "hue": float(h_v * 360)})
            return sorted(color_data, key=lambda x: x["weight"], reverse=True)
        except Exception as e:
            print(f"[ColorCapitalEngine] K-Means error: {e}")
            return []

    def _generate_research_maps(
        self, img_np: np.ndarray, mask: np.ndarray, config: Optional[Dict] = None
    ) -> Dict[str, str]:
        if config is None:
            config = {"vibrancy_weight": 1.0}
        v_weight_factor = config.get("vibrancy_weight", 1.0)
        h, w = img_np.shape[:2]
        vibrancy_map = np.zeros((h, w, 3), dtype=np.float32)
        hue_map = np.zeros((h, w, 3), dtype=np.float32)
        palette_map = img_np.copy() * 0.2

        if not np.any(mask):
            return {}

        pixels = img_np[mask]
        pixel_vibrancy = np.max(pixels, axis=1) - np.min(pixels, axis=1)

        # Vibrancy map
        v_diff = pixel_vibrancy.max() - pixel_vibrancy.min() + 1e-6
        v_norm = (pixel_vibrancy - pixel_vibrancy.min()) / v_diff
        v_colors = np.stack([v_norm, np.full_like(v_norm, 0.2), 1.0 - v_norm], axis=-1)
        vibrancy_map[mask] = v_colors

        # Hue map
        r, g, b = pixels[:, 0], pixels[:, 1], pixels[:, 2]
        max_c = np.max(pixels, axis=1)
        min_c = np.min(pixels, axis=1)
        diff = max_c - min_c + 1e-6
        hues = np.zeros_like(max_c)
        r_mask = max_c == r
        g_mask = (max_c == g) & ~r_mask
        b_mask = (max_c == b) & ~r_mask & ~g_mask
        hues[r_mask] = ((g[r_mask] - b[r_mask]) / diff[r_mask]) % 6
        hues[g_mask] = ((b[g_mask] - r[g_mask]) / diff[g_mask]) + 2
        hues[b_mask] = ((r[b_mask] - g[b_mask]) / diff[b_mask]) + 4
        hues /= 6.0
        hh = hues * 6.0
        xx = 1.0 - np.abs(hh % 2.0 - 1.0)
        h_rgb = np.zeros((len(pixels), 3))
        for rng, cols in [
            ((0, 1), lambda h, x: [np.ones_like(h), x, np.zeros_like(h)]),
            ((1, 2), lambda h, x: [x, np.ones_like(h), np.zeros_like(h)]),
            ((2, 3), lambda h, x: [np.zeros_like(h), np.ones_like(h), x]),
            ((3, 4), lambda h, x: [np.zeros_like(h), x, np.ones_like(h)]),
            ((4, 5), lambda h, x: [x, np.zeros_like(h), np.ones_like(h)]),
            ((5, 6), lambda h, x: [np.ones_like(h), np.zeros_like(h), x]),
        ]:
            m = (hh >= rng[0]) & (hh < rng[1])
            if np.any(m):
                h_rgb[m] = np.stack(cols(hh[m], xx[m]), axis=-1)
        hue_map[mask] = h_rgb

        # Palette map (K-Means)
        w_vals = 1.0 + (pixel_vibrancy ** 2) * (v_weight_factor * 20.0)
        sample_pixels = pixels[:5000] if len(pixels) > 5000 else pixels
        sample_weights = w_vals[:5000] if len(w_vals) > 5000 else w_vals
        try:
            kmeans = MiniBatchKMeans(n_clusters=5, random_state=42, n_init=1, batch_size=256)
            kmeans.fit(sample_pixels, sample_weight=sample_weights)
            dists = np.linalg.norm(pixels[:, np.newaxis] - kmeans.cluster_centers_, axis=2)
            palette_map[mask] = kmeans.cluster_centers_[np.argmin(dists, axis=1)]
        except Exception as e:
            print(f"[ColorCapitalEngine] Palette K-Means error: {e}")

        def b64_img(arr):
            out_rgb = (np.clip(arr, 0, 1) * 255).astype(np.uint8)
            _, buffer = cv2.imencode(".jpg", cv2.cvtColor(out_rgb, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 85])
            return "data:image/jpeg;base64," + base64.b64encode(buffer).decode()

        return {"vibrancy": b64_img(vibrancy_map), "hue": b64_img(hue_map), "palette": b64_img(palette_map)}


# ── Helpers ────────────────────────────────────────────────────────────────────

def _canonical_category(class_name_lower: str) -> str:
    if "building" in class_name_lower or "skyscraper" in class_name_lower or "house" in class_name_lower:
        return "building"
    if "sky" in class_name_lower:
        return "sky"
    if "tree" in class_name_lower or "plant" in class_name_lower or "grass" in class_name_lower or "vegetation" in class_name_lower:
        return "vegetation"
    if "road" in class_name_lower or "street" in class_name_lower:
        return "road"
    if "sidewalk" in class_name_lower:
        return "sidewalk"
    if "car" in class_name_lower or "truck" in class_name_lower or "bus" in class_name_lower or "vehicle" in class_name_lower:
        return "vehicle"
    if "person" in class_name_lower:
        return "person"
    if "sign" in class_name_lower or "billboard" in class_name_lower:
        return "signage"
    return "other"


# Singleton
color_capital_engine = ColorCapitalEngine()
