# Color of Capital — Module Reference

## Research Purpose
Investigates how neighbourhood income levels (census tract ACS median household income) 
manifest in the color composition of **commercial corridors** as captured through 
Google Street View imagery. The hypothesis is that higher-income tracts display 
more deliberate, branded color palettes on commercial frontage, while lower-income 
tracts show more utilitarian, faded, or signage-heavy palettes.

## Architecture

```
src/modules/color-analysis/          ← Frontend module
  index.ts                           ← Re-export barrel
  README.md                          ← This file

src/components/lab/
  StreetColorAnalysis.tsx            ← UI component (pill + filmstrip + controls)

backend/modules/color_analysis/      ← Backend module
  __init__.py
  orchestrator.py                    ← CityOrchestrator (batch archive jobs)
  gsv_service.py                     ← GSVService (fetch + disk persistence)

backend/
  city_orchestrator.py               ← Live source (canonical, orchestrator.py is a copy)
  gsv_service.py                     ← Live source (canonical, gsv_service.py is a copy)
  main.py                            ← API endpoints:
    GET  /city/archive/estimate      ← Road network sampling preview
    POST /city/archive/start         ← Start batch archive job
    GET  /city/archive/status/{id}   ← Poll job progress
    GET  /city/archive/load-cached   ← Load all disk images (cache mode)
    GET  /city/archive/archived-points ← GeoJSON of archived locations

backend/data/archive/{city}/{geoid}/ ← Image storage
  tract_metadata.json                ← { geoid, income, income_label, city }
  {lat}_{lng}_{heading}.webp         ← L + R pairs per sample point
```

## Road Network Filtering
Only **primary, secondary, tertiary, tertiary_link, trunk, trunk_link** roads are 
sampled. Residential and unclassified roads are excluded to avoid sampling house 
facades which would dilute the commercial corridor signal.

## Cache vs Live Mode
| Toggle | Behaviour |
|--------|-----------|
| CACHE ON | Reads existing disk WebPs → filmstrip → segmentation. Zero API calls. |
| CACHE OFF | Live-fetches from Google Street View, respects `samples_per_tract` budget. |

## Image Scale
- Boston at 25 samples/tract × 641 tracts = ~11,318 locations × 2 (L+R) = **~22,636 images**
- With commercial road filtering: estimated **~6,000–9,000 images** (fewer residential tracts have qualifying roads)
- Segmentation is subsampled to max 12 representative images per session for performance

## Census Income Mapping
- Source: ACS 5-Year Estimates, Table B19013 (Median Household Income)
- GEOID alignment: 11-digit tract GEOID (2 state + 3 county + 6 tract)
- Block group GEOIDs (12-char) are truncated to 11 chars for lookup
