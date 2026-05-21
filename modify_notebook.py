import json

with open("logistics-project/storefront_clipseg_tpu.ipynb", "r") as f:
    nb = json.load(f)

# Find the cell with "def run_batch():"
for cell in nb["cells"]:
    if cell["cell_type"] == "code" and "def run_batch():\n" in "".join(cell.get("source", [])):
        source = "".join(cell["source"])
        
        # We replace the loop body for processing
        new_source = """CONTINUOUS_MODE = True

def run_batch():
    download_pending()
    
    from IPython.display import display, clear_output
    import base64
    from io import BytesIO
    
    all_images = glob.glob(f"{IMAGE_DIR}/*.jpg") + glob.glob(f"{IMAGE_DIR}/*.png")
    processed_count = 0
    
    COLORS = [
        [0, 150, 255],   # storefront
        [0, 255, 255],   # window
        [255, 50, 50],   # door
        [255, 255, 0],   # signage
        [100, 100, 100], # pavement
        [50, 200, 50],   # tree
        [200, 100, 50],  # brick facade
        [150, 200, 255], # glass
        [255, 100, 200], # awning
    ]
    
    for img_p in all_images:
        fname = os.path.basename(img_p)
        try:
            # Inference
            preds, img = process_image(img_p)
            
            overlay = np.zeros((*img.size[::-1], 4), dtype=np.uint8)
            area_stats = {}
            for i, p in enumerate(PROMPTS):
                mask = (preds[i] > 0.5).numpy().astype(float)
                coverage = float(np.mean(mask))
                area_stats[p] = coverage
                
                # Apply color mask
                if coverage > 0.01:
                    rgb = np.array(COLORS[i % len(COLORS)], dtype=np.uint8)
                    alpha = (mask * 140).astype(np.uint8)
                    mask_indices = alpha > 0
                    overlay[mask_indices, :3] = rgb
                    overlay[mask_indices, 3] = alpha[mask_indices]
            
            overlay_img = Image.fromarray(overlay, mode="RGBA")
            blended_img = Image.alpha_composite(img.convert("RGBA"), overlay_img).convert("RGB")
            
            # Display inline in notebook
            print(f"--- Segmented {fname} ---")
            for k, v in area_stats.items():
                if v > 0.01:
                    print(f"{k}: {v*100:.1f}%")
            display(blended_img)
            
            # Base64 encode
            buffered = BytesIO()
            blended_img.save(buffered, format="JPEG", quality=85)
            img_b64 = base64.b64encode(buffered.getvalue()).decode("utf-8")
            
            if BACKEND_URL:
                print(f"Sending results for {fname} back to local backend...")
                payload = {"filename": fname, "results": area_stats, "overlay_b64": img_b64}
                r = requests.post(f"{BACKEND_URL}/analysis/save-segmentation", json=payload)
                if r.status_code == 200:
                    processed_count += 1
                    os.remove(img_p)
                    
        except Exception as e:
            print(f"Error processing {fname}: {e}")
            
    return processed_count

if CONTINUOUS_MODE:
    print("Starting Continuous Polling (10s intervals)... Press Stop to interrupt.")
    while True:
        num_processed = run_batch()
        if num_processed > 0:
            print(f"Successfully processed {num_processed} images.")
        time.sleep(10)
else:
    run_batch()
"""
        # Explode back to list of lines keeping newlines
        lines = [line + "\n" for line in new_source.split("\n")]
        # Remove trailing newline on the very last string (if we split on \n)
        lines[-1] = lines[-1].rstrip("\n")
        cell["source"] = lines

with open("logistics-project/storefront_clipseg_tpu.ipynb", "w") as f:
    json.dump(nb, f, indent=1)

