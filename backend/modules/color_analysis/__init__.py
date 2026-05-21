"""
Color of Capital — City-Scale GSV Archiving Module
====================================================
Handles city-wide Google Street View image archiving, organized by
census tract, with income metadata and commercial corridor filtering.

Entry points:
  orchestrator.py  — CityOrchestrator: manages batch archive jobs
  gsv_service.py   — GSVService: handles individual image fetch + disk persistence
"""
from .orchestrator import CityOrchestrator, city_orchestrator
from .gsv_service import GSVService, gsv_service
