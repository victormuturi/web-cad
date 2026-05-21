import base64
import io
import numpy as np
import cv2
import torch
from typing import Dict, Any, List, Optional
from PIL import Image

class YOLOPanopticService:
    """
    YOLOv8-based segmentation service for urban analysis.
    Provides faster inference and specialized detection for 'window' and 'glass'
    if the model supports it. Uses yolov8n-seg.pt as default.
    """
    def __init__(self, model_path="yolov8n-seg.pt"):
        self.model_path = model_path
        self.model = None
        self.device = "cpu"
        
    def _ensure_loaded(self):
        if self.model is not None:
            return
            
        from ultralytics import YOLO
        
        if torch.backends.mps.is_available():
            self.device = "mps"
        elif torch.cuda.is_available():
            self.device = "cuda"
            
        print(f"[YOLO-Seg] Loading {self.model_path} on {self.device}...")
        self.model = YOLO(self.model_path)
        print("[YOLO-Seg] Model loaded successfully.")

    def run_inference(self, image_b64: str) -> dict:
        self._ensure_loaded()

        if "," in image_b64:
            image_b64 = image_b64.split(",")[1]

        img_bytes = base64.b64decode(image_b64)
        img_pil = Image.open(io.BytesIO(img_bytes)).convert("RGB")
        img_np = np.array(img_pil)
        h, w = img_np.shape[:2]

        # Run YOLO inference
        results = self.model(img_np, device=self.device, verbose=False)
        result = results[0]

        # Convert YOLO results to a format compatible with SegmentationPipeline
        # We need: panoptic_seg (H x W), segments_info (list)
        
        panoptic_seg = np.zeros((h, w), dtype=np.int32)
        segments_info = []
        
        if result.masks is not None:
            # YOLO masks are a list of masks for each detected object
            masks = result.masks.data.cpu().numpy() # [N, H, W]
            classes = result.boxes.cls.cpu().numpy()
            
            for i in range(len(masks)):
                seg_id = i + 1
                mask = masks[i]
                
                # Resize mask to original image size if needed
                if mask.shape[0] != h or mask.shape[1] != w:
                    mask = cv2.resize(mask, (w, h), interpolation=cv2.INTER_NEAREST)
                
                bool_mask = mask > 0.5
                panoptic_seg[bool_mask] = seg_id
                
                class_id = int(classes[i])
                class_name = self.model.names[class_id]
                
                segments_info.append({
                    "id": seg_id,
                    "label_id": class_id,
                    "class_name": class_name,
                    "pixel_count": int(np.sum(bool_mask)),
                    "is_thing": True # YOLO detects things
                })

        return {
            "panoptic_seg": panoptic_seg,
            "segments_info": segments_info,
            "img_np": img_np.astype(np.float32) / 255.0,
            "h": h,
            "w": w,
        }

# Singleton
yolo_service = YOLOPanopticService()
