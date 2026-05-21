from fastapi import FastAPI, UploadFile, File, HTTPException, Form, Depends, Request, Body
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, RedirectResponse
from fastapi.concurrency import run_in_threadpool
import asyncio
import json
import os
import subprocess
import base64
import io
import shutil
import numpy as np
import traceback
from datetime import datetime
from pathlib import Path
from jinja2 import Template
from sqlalchemy.orm import Session

from package_store import get_store as get_package_store

# All services moved to lazy-loading to prevent macOS SegFaults on startup
# from socio_economic_service import socio_economic_service
# etc.
# AI Services moved to lazy loading in endpoints to prevent macOS SegFaults on startup
# from panoptic_service import panoptic_service
# etc.

from pydantic import BaseModel
from database import engine, Base, SessionLocal, Site as SiteModel, Search as SearchModel, Bookmark as BookmarkModel, Folder as FolderModel, QueryLog as QueryLogModel

def get_db():
    """SQLAlchemy session dependency for FastAPI routes."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

from typing import List, Optional, Any, Dict

# Create tables
Base.metadata.create_all(bind=engine)

app = FastAPI(title="Web CAD API")

# Allow CORS for local dev
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── WebCAD Routers (Phase 1 decomposition) ────────────────────────────────────
# Routes are now organized into discrete routers. main.py retains legacy routes
# during the migration period; once confirmed stable the duplicates below will
# be pruned to leave main.py as a pure startup file.
from routers import persistence, store, analysis, workspace
app.include_router(persistence.router)
app.include_router(store.router)
app.include_router(analysis.router)
app.include_router(workspace.router)
# ─────────────────────────────────────────────────────────────────────────────

@app.get("/")
def read_root():
    return {"message": "Web CAD Backend Operational"}

@app.post("/debug/log")
async def receive_debug_log(payload: dict = Body(...)):
    msg = payload.get("message", "no-msg")
    data = payload.get("data", {})
    print(f"[FRONTEND_DEBUG] {msg} | {json.dumps(data)}")
    return {"status": "logged"}


# ─── Analysis Module Registry Endpoints ──────────────────────────────────────

@app.get("/health")
@app.head("/health")
def health_check():
    return {"status": "ok-v2"}



# --- Urban Analysis ---
@app.post("/analysis/urban-context")
async def get_urban_context_post(request: dict):
    """

    Returns POIs and road structure around a location. 
    Accepts optional polygon for precise site analysis.
    """
    try:
        lat = request.get('lat')
        lng = request.get('lng')
        radius = request.get('radius', 1.0)
        polygon = request.get('polygon')
        scale = request.get('scale', 'neighborhood')
        h3_index = request.get('h3_index')
        
        if lat is None or lng is None:
            raise HTTPException(status_code=400, detail="lat and lng are required")

        # Submit to Job Manager
        from job_manager import job_manager
        from urban_analysis_service import urban_analysis_service
        job_id = job_manager.submit_job(
            job_type="urban_analysis",
            payload={"lat": lat, "lng": lng, "radius_km": radius, "polygon_coords": polygon, "scale": scale, "h3_index": h3_index},
            task_func=urban_analysis_service.analyze_urban_context
        )
        
        # Blocking wait for legacy frontend
        results = await wait_for_job(job_id)
        return results
    except HTTPException as he:
        raise he
    except Exception as e:
        print(f"Urban Analysis Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))



@app.post("/analysis/translate")
async def translate_entities(request: dict):
    """
    Translates a list of entities (POIs, footprints) to a target language.
    Request: {"entities": [...], "target_language": "ja"}
    Also supports legacy "pois" key.
    """
    try:
        entities = request.get('entities', [])
        if not entities:
            # Fallback for legacy calls
            entities = request.get('pois', [])
            
        target_lang = request.get('target_language', 'en')
        if not entities:
            return []
            
        # Use new service method
        from urban_analysis_service import urban_analysis_service
        result = await run_in_threadpool(urban_analysis_service.translate_entities, entities, target_lang)
        return result
    except Exception as e:
        print(f"[API] Translation Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/analysis/generative-ui")
async def generate_ui(request: dict):
    """
    Generates a dynamic UI schema based on a user prompt and current context.
    """
    try:
        prompt = request.get('prompt')
        context = request.get('context', {})
        if not prompt:
            raise HTTPException(status_code=400, detail="prompt required")
            
        from generative_ui_service import generative_ui_service
        result = await run_in_threadpool(generative_ui_service.generate_dashboard_schema, prompt, context)
        return result
    except Exception as e:
        print(f"[API] Generative UI Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/analysis/identity")
async def analyze_identity(request: dict):
    """
    Synthesizes Place Identity (Lynchian Analysis).
    Request: {"lat": float, "lng": float, "segformer_data": dict}
    """
    try:
        lat = request.get('lat')
        lng = request.get('lng')
        seg_data = request.get('segformer_data')
        
        if lat is None or lng is None:
            raise HTTPException(status_code=400, detail="lat/lng required")
            
        from urban_analysis_service import urban_analysis_service
        result = await run_in_threadpool(urban_analysis_service.analyze_identity, lat, lng, seg_data)
        return result
    except Exception as e:
        print(f"[API] Identity Analysis Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/analysis/gis-layers")
async def get_gis_layers(lat: float, lng: float):
    from gis_layer_service import gis_layer_service
    """
    Returns GIS simulation layers (UHI, Wind, Soil).
    """
    try:
        results = await run_in_threadpool(gis_layer_service.get_gis_layers, lat, lng)
        return results
    except Exception as e:
        print(f"GIS Layer Fetch Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/analysis/gis/infrastructure")
async def get_infrastructure_layer(lat: float, lng: float):
    from gis_layer_service import gis_layer_service
    """
    Fetches REAL infrastructure data (Power, Waste, Telecom) + Inferred Water/Sewer.
    """
    try:
        return await run_in_threadpool(gis_layer_service.get_real_infrastructure, lat, lng)
    except Exception as e:
        print(f"Infra Fetch Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/analysis/gis/cultural")
async def get_cultural_layer(lat: float, lng: float):
    from gis_layer_service import gis_layer_service
    """
    Fetches Cultural Pulse based on REAL POI density/diversity.
    """
    try:
        return await run_in_threadpool(gis_layer_service.get_real_cultural_pulse, lat, lng)
    except Exception as e:
        print(f"Cultural Fetch Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/analysis/section")
async def process_section(request: dict):
    from gis_layer_service import gis_layer_service
    """
    Calculates a section cut along a provided polyline.
    Request body: {"points": [{"lat": ..., "lng": ...}, ...]}
    """
    try:
        points = request.get('points')
        if not points or len(points) < 2:
            raise HTTPException(status_code=400, detail="At least two points are required")
        
        # Run calculation in threadpool as it uses Shapely/OSMnx
        results = await run_in_threadpool(gis_layer_service.calculate_section, points)
        return results
    except Exception as e:
        print(f"Section Analysis Error: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/analysis/urban-context")
async def get_urban_context_get(lat: float, lng: float, radius: float = 1.0):
    """
    GET version for quick lookups using center point only.
    """
    return await get_urban_context_post({"lat": lat, "lng": lng, "radius": radius})

@app.get("/analysis/buildings")
async def get_buildings(lat: float, lng: float, radius: float = 0.5):
    """
    Returns only building footprints for faster loading.
    """
    try:
        from urban_analysis_service import urban_analysis_service
        results = await run_in_threadpool(urban_analysis_service.get_buildings_only, lat, lng, radius)
        return results
    except Exception as e:
        print(f"Building Fetch Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/analysis/places")
async def get_places(lat: float, lng: float, radius: float = 0.5):
    """
    Returns only POIs for faster loading.
    """
    try:
        from urban_analysis_service import urban_analysis_service
        results = await run_in_threadpool(urban_analysis_service.get_places_only, lat, lng, radius)
        return results
    except Exception as e:
        print(f"Places Fetch Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/analysis/site-terrain")
async def analyze_site_terrain(request: dict):
    """
    Analyzes terrain and landscaping for a specific site polygon.
    Request: { "polygon": [ { "lat": ..., "lng": ... }, ... ] }
    """
    try:
        polygon = request.get("polygon")
        if not polygon or len(polygon) < 3:
             raise HTTPException(status_code=400, detail="Valid polygon required")

        # Job Manager for heavy lifting
        from job_manager import job_manager
        from urban_analysis_service import urban_analysis_service
        job_id = job_manager.submit_job(
            job_type="terrain_analysis",
            payload={"polygon_coords": polygon},
            task_func=urban_analysis_service.analyze_terrain
        )
        
        results = await wait_for_job(job_id)
        return results
    except HTTPException as he:
        raise he
    except Exception as e:
        print(f"Terrain Analysis Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/analysis/recommend-building-type")
async def recommend_building_type(lat: float, lng: float):
    """
    Recommends a building type based on context and weather.
    """
    try:
        from job_manager import job_manager
        from urban_analysis_service import urban_analysis_service
        job_id = job_manager.submit_job(
            job_type="building_recommendation",
            payload={"lat": lat, "lng": lng},
            task_func=urban_analysis_service.recommend_building_type
        )
        results = await wait_for_job(job_id)
        return results
    except HTTPException as he:
        raise he
    except Exception as e:
        print(f"Recommendation Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/analysis/roads")
async def analyze_roads(lat: float, lng: float, radius: float = 1.0):
    """
    Analyzes road network topology and capacity.
    """
    try:
        from urban_analysis_service import urban_analysis_service
        results = await run_in_threadpool(urban_analysis_service.analyze_roads, lat, lng, radius)
        return results
    except Exception as e:
        print(f"Road Analysis Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/analysis/walkability")
async def analyze_walkability(request: dict):
    """
    Calculates 5-minute (or custom) walking boundary.
    """
    try:
        lat = request.get('lat')
        lng = request.get('lng')
        minutes = request.get('minutes', 5)
        
        if lat is None or lng is None:
             raise HTTPException(status_code=400, detail="Coords required")

        # Run in threadpool as graph ops are CPU bound
        from urban_analysis_service import urban_analysis_service
        polygon = await run_in_threadpool(urban_analysis_service.analyze_walkability, lat, lng, minutes)
        
        return {"status": "success", "polygon": polygon}
    except Exception as e:
        print(f"Walkability Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# --- New Data Analysis Endpoints ---

@app.get("/analysis/demographics/income")
async def get_income_data(lat: float, lng: float):
    """
    Fetches median household income for the given location (US only).
    """
    # Use get_income_map if we want polygons, but for now the frontend expects single value?
    # Actually, let's return the map if requested, or just always map?
    # The user asked for "various areas", implying a map.
    # We should add a new endpoint or switch. Let's add a new endpoint for map.
    from socio_economic_service import socio_economic_service
    return await run_in_threadpool(socio_economic_service.get_demographics, lat, lng)

@app.get("/analysis/demographics/income-map")
async def get_income_map(lat: float, lng: float):
    """
    Fetches GeoJSON of income tracts around point.
    """
    from socio_economic_service import socio_economic_service
    return await run_in_threadpool(socio_economic_service.get_income_map, lat, lng)

@app.get("/analysis/market/trends")
async def get_search_trends(keyword: str, lat: float = 0, lng: float = 0):
    """
    Fetches Google Trends search interest.
    """
    from socio_economic_service import socio_economic_service
    return await run_in_threadpool(socio_economic_service.get_search_interest, keyword, lat, lng)

@app.get("/analysis/transport/ev-stations")
async def get_ev_stations(lat: float, lng: float, radius: float = 5.0):
    """
    Fetches EV charging stations (Open Charge Map).
    """
    from transport_service import transport_service
    return await run_in_threadpool(transport_service.get_ev_stations, lat, lng, radius)

@app.get("/analysis/environment/surface-temp")
async def get_surface_temp(lat: float, lng: float, season: str = "current"):
    """
    Fetches LST, optionally for a specific season (winter, spring, summer, fall).
    """
    from environment_service import environment_service
    if season.lower() == "current":
        return await run_in_threadpool(environment_service.get_surface_temperature, lat, lng)
    else:
         return await run_in_threadpool(environment_service.get_seasonal_temp, lat, lng, season)

@app.get("/gis/boundaries")
async def fetch_boundaries(lat: float, lng: float, level: int = 4):
    """
    Fetch political boundaries for a location at a specific admin level.
    """
    try:
        print(f"GIS Fetch Request: lat={lat}, lng={lng}, level={level}")
        
        # Optimization: Round coords to 3 decimals (~100m) to hit LRU cache more often
        # Admin boundaries are large, so micro-movements shouldn't trigger new fetches.
        lat_r = round(lat, 3)
        lng_r = round(lng, 3)

        from job_manager import job_manager
        from airport_planning.data_ingestion import get_political_boundaries
        job_id = job_manager.submit_job(
            job_type="gis_boundaries",
            payload={"lat": lat_r, "lng": lng_r, "level": level},
            task_func=get_political_boundaries
        )
        boundaries = await wait_for_job(job_id)
        
        print(f"GIS Fetch Result: Found {len(boundaries)} boundaries for level {level}")
        return {"status": "success", "boundaries": boundaries}
    except HTTPException as he:
        raise he
    except Exception as e:
        print(f"GIS error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/analysis/elevation")
async def fetch_elevation(lat_min: float, lng_min: float, lat_max: float, lng_max: float, resolution: int = 15):
    """
    Fetch elevation grid for a bounding box.
    """
    try:
        from airport_planning.data_ingestion import get_elevation_grid
        grid = await run_in_threadpool(get_elevation_grid, lat_min, lng_min, lat_max, lng_max, resolution)
        return {"status": "success", "grid": grid}
    except Exception as e:
        print(f"Elevation error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# --- Airport Planning Module ---
@app.post("/planning/airport")
async def plan_airport(request: dict):
    """
    Trigger the airport planning pipeline.
    """
    try:
        from airport_planning.pipeline import run_planning_pipeline
        results = run_planning_pipeline(request)
        return results
    except Exception as e:
        print(f"Airport Planning Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# --- Pinterest Integration ---

@app.get("/auth/pinterest/url")
def get_pinterest_auth_url():
    from pinterest_service import pinterest_service
    return {"url": pinterest_service.get_auth_url()}

@app.get("/auth/pinterest/callback")
def pinterest_callback(code: str):
    from pinterest_service import pinterest_service
    success = pinterest_service.exchange_code_for_token(code)
    if success:
        # Redirect to frontend with success flag
        from fastapi.responses import RedirectResponse
        return RedirectResponse(url="http://localhost:5173/?pinterest_auth=success")
    else:
        return {"error": "Authentication failed"}

@app.get("/pinterest/boards")
def get_pinterest_boards():
    from pinterest_service import pinterest_service
    return pinterest_service.get_user_boards()

@app.get("/pinterest/boards/{board_id}/pins")
def get_pinterest_board_pins(board_id: str):
    from pinterest_service import pinterest_service
    return pinterest_service.get_board_pins(board_id)

@app.post("/pinterest/pins/{pin_id}/apply")
def apply_pin_inspiration(pin_id: str, pin_data: dict):
    from pinterest_service import pinterest_service
    # Analyze the pin to get design prompts
    # In a real app, we might fetch the pin fresh, but passing data saves a call
    result = pinterest_service.analyze_pin_image(pin_data)
    return result


# --- Massing & Smart Design ---

@app.post("/analysis/massing/generate")
async def generate_massing_options(request: dict):
    from massing_service import massing_service
    """
    Generates smart massing options based on site context and chosen typology.
    """
    try:
        site_context = request.get('site_context', {})
        program_data = request.get('program_data', {})
        image_data = request.get('image_data')
        options = massing_service.generate_options(site_context, program_data, image_data=image_data)
        return {"status": "success", "options": options}
    except Exception as e:
        print(f"Massing Generation Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/analysis/typology/recommend")
async def recommend_typologies(request: dict):
    """
    Uses AI to recommend the best building typologies for a site.
    """
    try:
        site_context = request.get('site_context', {})
        templates = request.get('templates', [])
        
        from llm_service import llm_service
        result = llm_service.analyze_typologies(site_context, templates)
        
        return {"status": "success", "data": result}
    except Exception as e:
        print(f"Typology Recommendation Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/analysis/massing/sculpt")
async def sculpt_massing_endpoint(request: dict):
    """
    Sculpts an existing massing strategy based on user prompt.
    """
    try:
        prompt = request.get('prompt')
        current_strategy = request.get('current_strategy', {})
        site_context = request.get('site_context', {})
        current_metrics = request.get('current_metrics', {})
        
        if not prompt:
            raise HTTPException(status_code=400, detail="Prompt is required")

        from llm_service import llm_service
        result = llm_service.sculpt_massing(prompt, current_strategy, site_context, current_metrics)
        return result
    except Exception as e:
        print(f"Sculpting Endpoint Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/analysis/adjacencies/generate")
async def generate_adjacencies_endpoint(request: dict):
    """
    Generates recommended adjacencies for a given typology and set of spaces.
    """
    try:
        typology_id = request.get('typology_id', 'general')
        spaces = request.get('spaces', [])
        site_context = request.get('site_context')
        
        if not spaces:
            raise HTTPException(status_code=400, detail="Spaces list is required")

        from llm_service import llm_service
        
        result = llm_service.generate_adjacencies(typology_id, spaces, site_context)
        
        return result
    except Exception as e:
        print(f"Adjacency Generation Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/analysis/typology/create")
async def create_custom_typology(request: dict):
    """
    Generates a custom program template based on user query (e.g. "Space Station").
    """
    try:
        query = request.get('query')
        if not query:
            raise HTTPException(status_code=400, detail="Query string is required")

        from llm_service import llm_service
        result = llm_service.generate_program_from_text(query)
        
        if not result:
             raise HTTPException(status_code=500, detail="Failed to generate program template")

        return {"status": "success", "template": result}
    except Exception as e:
        print(f"Custom Typology Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ── Mobility Analysis Endpoints ───────────────────────────────────────

@app.post("/analysis/mobility/full")
async def analyze_mobility_full(request: dict):
    from mobility_service import mobility_service
    """
    Full mobility analysis (infrastructure + activity + flow + gateways).
    Heavy operation - runs all 8 analysis methods.
    """
    try:
        lat = request.get('lat')
        lng = request.get('lng')
        radius = request.get('radius', 1.0)
        if lat is None or lng is None:
            raise HTTPException(status_code=400, detail="lat and lng required")

        result = await run_in_threadpool(mobility_service.analyze_full, lat, lng, radius)
        return {"status": "success", **result}
    except HTTPException as he:
        raise he
    except Exception as e:
        print(f"Mobility Full Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/analysis/mobility/infrastructure")
async def analyze_mobility_infrastructure(lat: float, lng: float, radius: float = 1.0):
    from mobility_service import mobility_service
    """Pedestrian + cycling infrastructure quality analysis."""
    try:
        pedestrian = await run_in_threadpool(
            mobility_service.analyze_pedestrian_infrastructure, lat, lng, radius
        )
        cycling = await run_in_threadpool(
            mobility_service.analyze_cycling_infrastructure, lat, lng, radius
        )
        return {"status": "success", "pedestrian": pedestrian, "cycling": cycling}
    except Exception as e:
        print(f"Mobility Infrastructure Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/analysis/mobility/activity")
async def analyze_mobility_activity(lat: float, lng: float, radius: float = 1.0):
    from mobility_service import mobility_service
    """Activity hotspots + temporal patterns."""
    try:
        hotspots = await run_in_threadpool(
            mobility_service.analyze_activity_hotspots, lat, lng, radius
        )
        temporal = await run_in_threadpool(
            mobility_service.analyze_popular_times, lat, lng, min(radius, 0.5)
        )
        return {"status": "success", "hotspots": hotspots, "temporal": temporal}
    except Exception as e:
        print(f"Mobility Activity Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/analysis/mobility/flow")
async def analyze_mobility_flow(lat: float, lng: float, radius: float = 0.8):
    from mobility_service import mobility_service
    """Movement flow estimation (desire lines + corridor intensity)."""
    try:
        result = await run_in_threadpool(
            mobility_service.estimate_movement_flows, lat, lng, radius
        )
        return {"status": "success", **result}
    except Exception as e:
        print(f"Mobility Flow Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/analysis/mobility/gateways")
async def analyze_mobility_gateways(lat: float, lng: float, radius: float = 1.5):
    from mobility_service import mobility_service
    """Gateway in/out flow analysis."""
    try:
        result = await run_in_threadpool(
            mobility_service.analyze_gateway_flows, lat, lng, radius
        )
        return {"status": "success", **result}
    except Exception as e:
        print(f"Mobility Gateway Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ── Urban AI Analysis Pipeline ───────────────────────────────────────────────

@app.post("/analysis/extract-pdf-text")
async def extract_pdf_text(request: dict):
    """
    Extracts plain text from a base64-encoded PDF file using pdfplumber.

    Request body:
        { "data": "<base64-encoded PDF bytes>", "filename": "optional_name.pdf" }

    Response:
        { "text": str, "pages": int, "filename": str }
    """
    import base64, io
    try:
        import pdfplumber
    except ImportError:
        raise HTTPException(status_code=500, detail="pdfplumber not installed. Run: pip install pdfplumber")

    try:
        b64 = request.get("data", "")
        filename = request.get("filename", "document.pdf")
        if not b64:
            raise HTTPException(status_code=400, detail="'data' field (base64 PDF) is required")

        # Decode base64 → bytes
        try:
            pdf_bytes = base64.b64decode(b64)
        except Exception:
            raise HTTPException(status_code=400, detail="Invalid base64 data")

        # Extract text with pdfplumber
        pages_text = []
        import pdfplumber
        with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
            n_pages = len(pdf.pages)
            for page in pdf.pages:
                text = page.extract_text()
                if text:
                    pages_text.append(text.strip())

        full_text = "\n\n".join(pages_text)
        if not full_text.strip():
            full_text = "[PDF contained no extractable text - may be a scanned image.]"

        print(f"[PDF Extract] '{filename}': {n_pages} pages, {len(full_text)} chars extracted")
        return {"text": full_text, "pages": n_pages, "filename": filename}

    except HTTPException as he:
        raise he
    except Exception as e:
        print(f"[PDF Extract] Error: {e}")
        import traceback; traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/analysis/urban-hypothesis")
async def interpret_urban_hypothesis(request: dict):
    """
    Sends a free-written designer hypothesis to DeepSeek.
    DeepSeek maps it to the predefined 55-tag urban taxonomy and returns
    structured weights consumable by the frontend CLD.

    Request body:
        { "text": "...", "site_context": { "lat": 0, "lng": 0, "city": "..." } }

    Response:
        {
            "hypothesis_summary": str,
            "primary_thesis": str,
            "tags": [ { "stimulus_layer", "tag", "cluster_id", "weight", "reason", "sub_factors" } ],
            "design_goals_activated": [str],
            "causal_hypotheses": [str]
        }
    """
    try:
        from llm_service import llm_service
        text = request.get("text", "").strip()
        if not text:
            raise HTTPException(status_code=400, detail="'text' field is required")

        site_context = request.get("site_context", {})
        result = await run_in_threadpool(llm_service.interpret_hypothesis, text, site_context)
        return result

    except HTTPException as he:
        raise he
    except Exception as e:
        print(f"[API] Urban Hypothesis Error: {e}")
        import traceback; traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/analysis/queries/live-match")
async def live_query_match(request: dict, db: Session = Depends(get_db)):
    text = request.get("text", "")
    lat = request.get("lat")
    lng = request.get("lng")
    from routers.analysis import get_live_match_cached
    return get_live_match_cached(text, lat, lng)

@app.post("/analysis/orchestrate-hypothesis")
async def orchestrate_urban_hypothesis(request: dict, db: Session = Depends(get_db)):
    try:
        from llm_service import llm_service
        from orchestrator import orchestrator
        
        text = request.get("text", "").strip()
        if not text:
            raise HTTPException(status_code=400, detail="'text' field is required")

        site_context = request.get("site_context", {})
        
        # 1. Base Hypothesis Interpretation
        interpretation = await run_in_threadpool(llm_service.interpret_hypothesis, text, site_context)
        
        # 2. Orchestration 
        orchestration_result = await run_in_threadpool(orchestrator.analyze_query, text, site_context)
        
        tags = interpretation.get("tags", [])
        
        payload = {
            "orchestration": orchestration_result,
            "causal_chain": None,
            "interpretation": interpretation
        }
        
        # Save to ecosystem QueryLog
        try:
            db_log = QueryLogModel(
                query_text=text,
                location_context=site_context,
                tags=tags,
                response_payload=payload
            )
            db.add(db_log)
            db.commit()
        except Exception as e:
            print(f"[API] Error saving query log: {e}")
            db.rollback()
            
        return payload

    except HTTPException as he:
        raise he
    except Exception as e:
        print(f"[API] Orchestrate Hypothesis Error: {e}")
        import traceback; traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/analysis/site-factors")
async def compute_site_factors(request: dict):
    """
    Runs spatial analysis (walkability, POI density, road network, terrain)
    on the given location and returns empirical weights keyed by CLD cluster ID.

    Request body:
        { "lat": float, "lng": float, "polygon": [ {"lat", "lng"}, ... ], "radius_km": 0.8 }

    Response:
        {
            "empirical_weights": { "uf_street": 0.8, "m_access": 0.6, ... },
            "data_sources_used": [str],
            "confidence": { cluster_id: "high" | "medium" | "low" | "inferred" }
        }
    """
    try:
        from urban_analysis_service import urban_analysis_service
        lat = request.get("lat")
        lng = request.get("lng")
        if lat is None or lng is None:
            raise HTTPException(status_code=400, detail="lat and lng are required")

        polygon = request.get("polygon")
        radius  = request.get("radius_km", 0.8)

        result = await run_in_threadpool(
            urban_analysis_service.compute_site_weights, lat, lng, polygon, radius
        )
        return result

    except HTTPException as he:
        raise he
    except Exception as e:
        print(f"[API] Site Factors Error: {e}")
        import traceback; traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))



# ── L.U.C.A. D4 - On-Demand Node Weight Synthesis ────────────────────────

@app.post("/analysis/synthesise-node")
async def synthesise_node_weight(request: dict):
    """Generates a synthetic weight for a CLD node when no model is installed."""
    try:
        from llm_service import llm_service
        factor  = request.get("factor", "").strip()
        hyp     = request.get("hypothesis", "").strip()
        related = request.get("related_weights", {})
        if not factor:
            raise HTTPException(status_code=400, detail="'factor' is required")
        result = await run_in_threadpool(llm_service.synthesise_node_weight, factor, hyp, related)
        return result
    except HTTPException as he:
        raise he
    except Exception as e:
        print(f"[L.U.C.A.] Node Synthesis Error: {e}")
        import traceback; traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))



# --- Census POI Scanner Endpoints ---

@app.post("/city/poi-scan/start")
async def start_poi_scan(request: dict):
    """
    Starts a background job that systematically scans census tracts
    (5 at a time in parallel), fetches OSM POIs, categorises them,
    identifies commercial corridors, and finds the nearest road segment
    per corridor.

    Body params:
        city           : str  — e.g. "Boston, MA"  (default)
        max_tracts     : int  — limit for testing (default null = all tracts)
        batch_size     : int  — parallel workers per batch (default 5)
        overwrite      : bool — re-run even if poi_analysis.json exists
        job_id         : str  — optional custom job ID
    """
    try:
        from census_poi_scanner import census_poi_scanner
        city         = request.get("city", "Boston, MA")
        max_tracts   = request.get("max_tracts", None)
        batch_size   = int(request.get("batch_size", 5))
        overwrite    = bool(request.get("overwrite", False))
        job_id       = request.get("job_id", None)

        job_id = census_poi_scanner.start_scan(
            city=city,
            job_id=job_id,
            max_tracts=int(max_tracts) if max_tracts is not None else None,
            batch_size=batch_size,
            overwrite=overwrite,
        )
        return {"status": "started", "job_id": job_id, "city": city}
    except Exception as e:
        import traceback; traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/city/poi-scan/status/{job_id}")
async def get_poi_scan_status(job_id: str):
    """
    Returns progress and live results for a running or completed POI scan.
    `results_preview` contains the last ≤10 analysed tracts with their
    corridor breakdown — useful for streaming updates to the frontend.
    """
    from census_poi_scanner import census_poi_scanner
    status = census_poi_scanner.get_status(job_id)
    if not status:
        raise HTTPException(status_code=404, detail="POI scan job not found")
    return status


@app.get("/city/poi-scan/tract/{city}/{geoid}")
async def get_tract_poi_analysis(city: str, geoid: str):
    """
    Returns the persisted poi_analysis.json for a single tract.
    Useful for on-demand tract drilldown from the map.
    """
    import json
    from pathlib import Path
    city_slug  = city.lower().strip().replace(" ", "_").replace(",", "")
    tract_path = Path(__file__).parent / "data" / "archive" / city_slug / geoid / "poi_analysis.json"
    if not tract_path.exists():
        raise HTTPException(status_code=404, detail=f"No POI analysis found for {geoid}")
    with open(tract_path) as f:
        return json.load(f)


@app.get("/city/poi-scan/summary/{city}")
async def get_city_poi_summary(city: str):
    """
    Aggregates all persisted poi_analysis.json files for a city into a
    FeatureCollection of tract centroids with POI composition properties.
    Ideal for rendering a choropleth of commercial-corridor density on the map.
    """
    import json
    from pathlib import Path
    city_slug    = city.lower().strip().replace(" ", "_").replace(",", "")
    archive_base = Path(__file__).parent / "data" / "archive" / city_slug

    if not archive_base.exists():
        return {"type": "FeatureCollection", "features": [], "city": city}

    features = []
    for tract_dir in sorted(archive_base.iterdir()):
        if not tract_dir.is_dir():
            continue
        poi_path = tract_dir / "poi_analysis.json"
        if not poi_path.exists():
            continue
        try:
            with open(poi_path) as f:
                data = json.load(f)
            c = data.get("centroid", {})
            if not c.get("lat") or not c.get("lng"):
                continue
            features.append({
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [c["lng"], c["lat"]]},
                "properties": {
                    "geoid":                  data["geoid"],
                    "income":                 data.get("income", 0),
                    "total_pois":             data.get("total_pois", 0),
                    "commercial_pois":        data.get("commercial_pois", 0),
                    "commercial_ratio":       data.get("commercial_ratio", 0),
                    "dominant_usage":         data.get("dominant_usage", "unknown"),
                    "corridors_count":        len(data.get("commercial_corridors", [])),
                    "poi_composition":        data.get("poi_composition", {}),
                    "dominant_corridor":      data.get("dominant_corridor"),
                    "road_segment_targets":   data.get("road_segment_targets", []),
                }
            })
        except Exception:
            pass

    return {"type": "FeatureCollection", "features": features, "city": city, "tract_count": len(features)}


@app.get("/city/poi-scan/corridors/{city}")
async def get_city_corridors(city: str):
    """
    Returns a GeoJSON FeatureCollection of all commercial corridor road LineStrings
    for a city, aggregated from per-tract poi_analysis.json files.
    Each Feature has properties: geoid, corridor_idx, road_name, dominant_category,
    poi_count, commercial_ratio — suitable for a Mapbox line layer colored by category.
    """
    import json
    from pathlib import Path
    city_slug    = city.lower().strip().replace(" ", "_").replace(",", "")
    archive_base = Path(__file__).parent / "data" / "archive" / city_slug

    if not archive_base.exists():
        return {"type": "FeatureCollection", "features": [], "city": city}

    features = []
    for tract_dir in sorted(archive_base.iterdir()):
        if not tract_dir.is_dir():
            continue
        poi_path = tract_dir / "poi_analysis.json"
        if not poi_path.exists():
            continue
        try:
            with open(poi_path) as f:
                data = json.load(f)
            geoid            = data["geoid"]
            commercial_ratio = data.get("commercial_ratio", 0)
            corridors        = data.get("commercial_corridors", [])

            import math
            def _clean(val):
                if isinstance(val, float) and math.isnan(val):
                    return "Unknown"
                return val

            for cidx, corridor in enumerate(corridors):
                for road_feat in corridor.get("road_geometries", []):
                    if road_feat.get("geometry", {}).get("type") != "LineString":
                        continue
                    features.append({
                        "type": "Feature",
                        "geometry": road_feat["geometry"],
                        "properties": {
                            "geoid":              geoid,
                            "corridor_idx":       cidx,
                            "is_dominant":        cidx == 0,
                            "road_name":          _clean(corridor.get("road_name")),
                            "dominant_category":  _clean(corridor.get("dominant_category")),
                            "poi_count":          _clean(corridor.get("poi_count")),
                            "radius_m":           _clean(corridor.get("radius_m", 0)),
                            "commercial_ratio":   _clean(commercial_ratio),
                            "debug_color":        road_feat.get("properties", {}).get("debug_color")
                        }
                    })
        except Exception:
            pass

    return {"type": "FeatureCollection", "features": features, "city": city}


@app.get("/city/poi-scan/sample-points/{city}")
async def get_city_corridor_sample_points(city: str, samples_per_tract: int = 25):
    """
    Returns a GeoJSON FeatureCollection of corridor-derived sample points for
    all analysed tracts in the city. These replace the old major-road estimate dots.
    Properties: geoid, corridor_idx, road_name, dominant_category, heading.
    """
    import json
    from pathlib import Path
    city_slug    = city.lower().strip().replace(" ", "_").replace(",", "")
    archive_base = Path(__file__).parent / "data" / "archive" / city_slug

    if not archive_base.exists():
        return {"type": "FeatureCollection", "features": [], "city": city}

    features = []
    for tract_dir in sorted(archive_base.iterdir()):
        if not tract_dir.is_dir():
            continue
        poi_path = tract_dir / "poi_analysis.json"
        if not poi_path.exists():
            continue
        try:
            with open(poi_path) as f:
                data = json.load(f)
            pts = data.get("sample_points", [])
            if not pts:
                continue
            # Scale if different density requested
            if samples_per_tract != 25 and pts:
                step = max(1, len(pts) // samples_per_tract)
                pts = pts[::step][:samples_per_tract]

            for pt in pts:
                features.append({
                    "type": "Feature",
                    "geometry": {"type": "Point", "coordinates": [pt["lng"], pt["lat"]]},
                    "properties": {
                        "type":               "sample_point",
                        "module":             "color_analysis",
                        "geoid":              data["geoid"],
                        "corridor_idx":       pt.get("corridor_idx", 0),
                        "road_name":          pt.get("road_name"),
                        "dominant_category":  pt.get("dominant_category"),
                        "heading":            pt.get("heading", 0),
                    }
                })
        except Exception:
            pass

    return {"type": "FeatureCollection", "features": features, "city": city}


# --- City-Wide Archiving Endpoints ---

@app.post("/city/archive/start")
async def start_city_archive(request: dict):
    """
    Triggers a background batch archive for an entire city.
    cache_only=True  -> read-only: only serve images already on disk, NO API calls.
    cache_only=False -> live: fetch new images from GSV, respecting samples_per_tract.
    """
    try:
        city = request.get("city", "Boston, MA")
        interval_m = int(request.get("interval_m", 50))
        samples_per_tract = int(request.get("samples_per_tract", 20))
        cache_only = bool(request.get("cache_only", False))
        job_id = request.get("job_id", f"{city.lower().replace(' ', '_').replace(',', '')}_archive")
        max_tracts = request.get("max_tracts")
        
        from city_orchestrator import city_orchestrator
        job_id = city_orchestrator.start_city_archive(city, interval_m, job_id, samples_per_tract, cache_only, max_tracts=max_tracts)
        return {"status": "started", "job_id": job_id, "cache_only": cache_only}
    except Exception as e:
        print(f"City Archive Start Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/city/archive/estimate")
async def estimate_city_archive(city: str, interval_m: int = 50, samples_per_tract: int = 20, corridors_only: bool = True):
    """
    Estimates total tracts and images for a city.
    """
    try:
        import osmnx as ox
        import geopandas as gpd
        import requests
        import json
        
        # 1. Geocode City Boundary (Fast)
        city_gdf = ox.geocode_to_gdf(city)
        bbox = city_gdf.total_bounds
        
        # 2. Get Tract Counts (TIGERweb - Fast)
        tiger_url = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Tracts_Blocks/MapServer/8/query"
        params = {
            "geometry": f"{bbox[0]},{bbox[1]},{bbox[2]},{bbox[3]}",
            "geometryType": "esriGeometryEnvelope",
            "spatialRel": "esriSpatialRelIntersects",
            "inSR": "4326",
            "outSR": "4326",
            "outFields": "GEOID,STATE,COUNTY,TRACT",  # Need STATE+COUNTY for income fetch
            "f": "geojson"
        }
        resp = requests.get(tiger_url, params=params, timeout=10)
        data = resp.json()
        
        if "features" not in data or len(data["features"]) == 0:
             print(f"[City Estimate] TIGERweb returned no features for {city}. BBox: {bbox}")
             return {
                "city": city,
                "error": "No census tracts found in this area. Try a more specific location.",
                "total_tracts": 0,
                "total_images_estimate": 0,
                "storage_gb_estimate": 0,
                "city_geojson": json.loads(city_gdf.to_json())
            }

        tracts_gdf = gpd.read_file(json.dumps(data), driver='GeoJSON')
        if tracts_gdf.crs is None:
            tracts_gdf.set_crs("EPSG:4326", inplace=True)
        
        # Ensure city_gdf is also 4326
        city_gdf = city_gdf.to_crs("EPSG:4326")
        
        tracts_in_city = gpd.clip(tracts_gdf, city_gdf)
        if len(tracts_in_city) == 0:
            print(f"[City Estimate] Clip resulted in 0 tracts for {city}. Using unclipped tracts as fallback.")
            tracts_in_city = tracts_gdf

        total_tracts = len(tracts_in_city)
        
        # 2.5 Fetch Income Data for these Tracts (Parallelized)
        income_map = {}
        try:
            county_keys = set()
            for _, row in tracts_in_city.iterrows():
                st = row.get('STATE')
                co = row.get('COUNTY')
                # Fallback: parse STATE and COUNTY from GEOID if columns absent
                # GEOID format: SSCCCTTTTTT (2+3+6=11 digits)
                if (not st or not co):
                    geoid_val = str(row.get('GEOID', ''))
                    if len(geoid_val) >= 5:
                        st = geoid_val[:2]
                        co = geoid_val[2:5]
                if st and co:
                    county_keys.add(f"{st}:{co}")
            
            print(f"[City Estimate] Fetching income for {len(county_keys)} counties: {county_keys}")
            
            import concurrent.futures
            def fetch_county_income(key):
                st, co = key.split(':')
                c_params = {"get": "B19013_001E", "for": "tract:*", "in": f"state:{st} county:{co}"}
                r = requests.get("https://api.census.gov/data/2021/acs/acs5", params=c_params, timeout=5)
                return r.json() if r.ok else None

            with concurrent.futures.ThreadPoolExecutor(max_workers=5) as executor:
                futures = {executor.submit(fetch_county_income, k): k for k in county_keys}
                for future in concurrent.futures.as_completed(futures):
                    key = futures[future]
                    data = future.result()
                    if data and isinstance(data, list) and len(data) > 1:
                        count = 0
                        for r in data[1:]:
                            try:
                                val = int(r[0]) if r[0] else 0
                                if val > 0:
                                    # Enforce 11-digit GEOID: State(2) + County(3) + Tract(6)
                                    clean_st = str(r[1]).zfill(2)
                                    clean_co = str(r[2]).zfill(3)
                                    clean_tr = str(r[3]).zfill(6)
                                    income_map[f"{clean_st}{clean_co}{clean_tr}"] = val
                                    count += 1
                            except (ValueError, TypeError):
                                pass
                        print(f"[City Estimate] County {key}: {count} tracts with income data")
                    else:
                        print(f"[City Estimate] County {key}: no data returned")
        except Exception as e:
            print(f"[City Estimate] Income fetch error: {e}")

        # Assign colors based on income — cyan saturation graduation (matches neighborhood service)
        def get_income_color(inc):
            if not inc or inc <= 0: return "#0a1a1a"   # Dark no-data
            if inc < 35000:  return "#003333"           # Very Low — deep teal
            if inc < 55000:  return "#005566"           # Low
            if inc < 85000:  return "#007799"           # Mid-Low
            if inc < 115000: return "#009bcc"           # Mid — bright teal
            if inc < 150000: return "#00c4e0"           # High — vivid cyan
            if inc < 200000: return "#00d4f0"           # Very High
            return "#00e5ff"                            # Top tier — full-brightness cyan
            
        # Final formatting: Ensure CRS is WGS84 and properties are set
        if tracts_in_city.crs is None: tracts_in_city.set_crs("EPSG:4326", inplace=True)
        tracts_in_city = tracts_in_city.to_crs("EPSG:4326")
        
        # Ensure only Polygons/MultiPolygons are sent
        tracts_in_city = tracts_in_city[tracts_in_city.geometry.type.isin(['Polygon', 'MultiPolygon'])].copy()
        
        income_found = 0
        for idx, row in tracts_in_city.iterrows():
            # Tract GEOIDs are 11 digits: State(2) + County(3) + Tract(6)
            full_geoid = str(row.get('GEOID', '')).zfill(11)
            geoid_11 = full_geoid[:11] 
            
            inc = income_map.get(geoid_11, 0)
            if inc > 0: income_found += 1
            
            tracts_in_city.at[idx, 'income'] = inc
            tracts_in_city.at[idx, 'fill'] = get_income_color(inc)
            tracts_in_city.at[idx, 'income_label'] = f"${inc:,}" if inc > 0 else "No Census Data"

        print(f"[City Estimate] Final count: {len(tracts_in_city)} tracts, {income_found} with valid income")

        # 3. Preview Points — corridor only (poi_analysis.json, thinned by interval_m)
        # Tracts without a scanned poi_analysis.json are skipped — no OSMnx fallback.
        preview_points = []
        valid_tracts_count = 0

        import math as _math

        def _haversine_m(lat1, lng1, lat2, lng2):
            R = 6_371_000
            dlat = _math.radians(lat2 - lat1)
            dlng = _math.radians(lng2 - lng1)
            a = _math.sin(dlat/2)**2 + _math.cos(_math.radians(lat1)) * _math.cos(_math.radians(lat2)) * _math.sin(dlng/2)**2
            return R * 2 * _math.asin(_math.sqrt(a))

        def _thin_by_interval(pts, interval):
            if not pts: return []
            kept = [pts[0]]
            for p in pts[1:]:
                if _haversine_m(kept[-1]["lat"], kept[-1]["lng"], p["lat"], p["lng"]) >= interval:
                    kept.append(p)
            return kept

        city_slug = city.split(",")[0].lower()
        archive_root = Path(os.path.dirname(__file__)) / "data" / "archive" / city_slug

        for _, row in tracts_in_city.iterrows():
            geoid = str(row.get("GEOID", ""))
            poi_path = archive_root / geoid / "poi_analysis.json"
            if not poi_path.exists():
                continue
            try:
                with open(poi_path) as f:
                    poi_data = json.load(f)
                all_pts = poi_data.get("sample_points", [])
                thinned = _thin_by_interval(all_pts, interval_m)
                for pt in thinned:
                    preview_points.append({
                        "type": "Feature",
                        "geometry": {"type": "Point", "coordinates": [pt["lng"], pt["lat"]]},
                        "properties": {"type": "sample_point", "source": "corridor", "geoid": geoid}
                    })
                if thinned:
                    valid_tracts_count += 1
            except Exception as e:
                print(f"[City Estimate] Corridor read error {geoid}: {e}")

        print(f"[City Estimate] {len(preview_points)} pts from {valid_tracts_count} scanned tracts at {interval_m}m interval.")


        # Each point gets Left & Right (Dual POV) = 2 images
        total_images_estimate = len(preview_points) * 2

        return {
            "city": city,
            "total_tracts": total_tracts,
            "valid_tracts_count": valid_tracts_count,
            "interval_m": interval_m,
            "estimated_points_count": len(preview_points),
            "total_images_estimate": total_images_estimate,
            "storage_gb_estimate": round((total_images_estimate * 25) / (1024 * 1024), 2),
            "city_geojson": json.loads(city_gdf.to_json()),
            "tracts_geojson": json.loads(tracts_in_city.to_json()),
            "preview_points": {"type": "FeatureCollection", "features": preview_points}
        }
    except Exception as e:
        print(f"Estimate Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/city/archive/status/{job_id}")
async def get_city_archive_status(job_id: str):
    """
    Returns the progress and status of a city archiving job.
    """
    from city_orchestrator import city_orchestrator
    status = city_orchestrator.get_status(job_id)
    if not status:
        raise HTTPException(status_code=404, detail="Job not found")
    return status

@app.get("/city/archive/load-cached")
async def load_cached_city_images(city: str):
    """
    Scans the on-disk archive for a city and returns all saved WebP images
    as base64-encoded payloads for the filmstrip and segmentation pipeline.
    CACHE MODE ONLY — no API calls made.
    """
    import base64, json
    from pathlib import Path

    archive_base = Path(__file__).parent / "data" / "archive" / city.lower().strip()
    if not archive_base.exists():
        return {"city": city, "images": [], "tracts": 0, "total": 0}

    images = []
    tracts_loaded = set()
    
    db_path = Path(__file__).parent / "data" / "sam_retail_images" / "sam_cache.db"
    
    # Pre-load cache if db exists to prevent hitting disk repeatedly
    cache_lookup = {}
    if db_path.exists():
        try:
            import sqlite3
            with sqlite3.connect(db_path) as conn:
                conn.row_factory = sqlite3.Row
                rows = conn.execute("SELECT id, masked_b64, features_json FROM gsv_cache").fetchall()
                for r in rows:
                    cache_lookup[r["id"]] = r
        except Exception as e:
            print(f"[Load Cached] Error reading SQLite cache: {e}")

    for tract_dir in sorted(archive_base.iterdir()):
        if not tract_dir.is_dir():
            continue
        geoid = tract_dir.name
        income = 0
        income_label = "Unknown"

        meta_path = tract_dir / "tract_metadata.json"
        if meta_path.exists():
            try:
                with open(meta_path) as f:
                    meta = json.load(f)
                income = meta.get("income", 0)
                income_label = meta.get("income_label", "Unknown")
            except Exception:
                pass

        for webp in sorted(tract_dir.glob("*.webp")):
            try:
                # Filename: {lat:.6f}_{lng:.6f}_{int(heading)}.webp
                stem = webp.stem
                last_us = stem.rfind('_')
                heading_s = stem[last_us+1:]
                rest = stem[:last_us]
                mid_us = rest.rfind('_')
                lat_s = rest[:mid_us]
                lng_s = rest[mid_us+1:]

                lat = float(lat_s)
                lng = float(lng_s)
                heading = float(heading_s)
                side = "L" if heading < 180 else "R"

                with open(webp, "rb") as f:
                    b64 = base64.b64encode(f.read()).decode("utf-8")

                # Match the exact cache key generation logic used in segmentation
                import hashlib
                cache_key_str = f"{round(lat,5)}_{round(lng,5)}_{round(heading,1)}_{side}"
                cache_key = hashlib.md5(cache_key_str.encode()).hexdigest()
                
                masked_b64 = None
                cached_features = None
                
                if cache_key in cache_lookup:
                    row = cache_lookup[cache_key]
                    masked_b64 = row["masked_b64"]
                    if row["features_json"]:
                        cached_features = json.loads(row["features_json"])

                images.append({
                    "image_b64": b64,
                    "lat": lat,
                    "lng": lng,
                    "heading": heading,
                    "side": side,
                    "geoid": geoid,
                    "income": income,
                    "income_label": income_label,
                    "is_archived": True,
                    "masked_b64": masked_b64,
                    "cached_features": cached_features
                })
                tracts_loaded.add(geoid)
            except Exception as e:
                print(f"[Load Cached] Error reading {webp}: {e}")

    return {"city": city, "images": images, "tracts": len(tracts_loaded), "total": len(images)}


@app.get("/city/archive/archived-points")
async def get_archived_points(city: str):
    """
    Returns a GeoJSON FeatureCollection of all archived image locations
    for a city, with is_archived=True on each feature.
    Used to show bright map dots where real data exists on disk.
    """
    from pathlib import Path

    archive_base = Path(__file__).parent / "data" / "archive" / city.lower().strip()
    if not archive_base.exists():
        return {"type": "FeatureCollection", "features": []}

    features = []
    seen = set()  # deduplicate by lat/lng (L+R share same location)
    for tract_dir in archive_base.iterdir():
        if not tract_dir.is_dir():
            continue
        geoid = tract_dir.name
        for webp in tract_dir.glob("*.webp"):
            try:
                stem = webp.stem
                last_us = stem.rfind('_')
                rest = stem[:last_us]
                mid_us = rest.rfind('_')
                lat_s = rest[:mid_us]
                lng_s = rest[mid_us+1:]
                lat = float(lat_s)
                lng = float(lng_s)
                key = f"{lat_s}_{lng_s}"
                if key in seen:
                    continue
                seen.add(key)
                features.append({
                    "type": "Feature",
                    "geometry": {"type": "Point", "coordinates": [lng, lat]},
                    "properties": {
                        "type": "sample_point",
                        "module": "color_analysis",
                        "geoid": geoid,
                        "is_archived": True
                    }
                })
            except Exception:
                pass

    return {"type": "FeatureCollection", "features": features}

# ── Module Registry (auto-built from manifests) ──────────────────────────────

@app.get("/analysis/modules/registry")
async def get_module_registry():
    """Returns all registered module manifests."""
    from orchestrator import orchestrator
    return {"modules": orchestrator.list_modules()}


# --- End of Endpoints ---




