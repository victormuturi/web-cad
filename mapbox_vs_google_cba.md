# Cost-Benefit Analysis: Mapbox GL vs. Google Maps Platform

As requested, here is a detailed Cost-Benefit Analysis (CBA) comparing Mapbox GL (our current platform) and Google Maps Platform for the WebCAD application.

## 1. Cost Comparison (Estimated)

| Feature | Mapbox GL JS (v3) | Google Maps Platform |
| :--- | :--- | :--- |
| **Map Loads** | **Free up to 50,000 / month.** Then $5 per 1,000 loads. | **Free up to 28,500 / month** (via $200 credit). Then $7 per 1,000 loads. |
| **3D Buildings** | **Included** (OSM-based vector tiles). High performance, minimal extra cost. | **Expensive.** Photorealistic 3D Tiles cost ~$0.60 per 1,000 requests (heavy bandwidth). |
| **Static Images** | 50,000 free / month. | $2 per 1,000 requests. |
| **Geocoding** | 100,000 free / month. | $5 per 1,000 requests. |

> [!IMPORTANT]
> **Summary on Cost**: Mapbox is significantly cheaper for a CAD-like application that relies heavily on 3D building data and frequent map interactions. The 50,000 free monthly loads combined with free 3D OSM buildings makes it the industry standard for urban analysis dashboards.

## 2. Technical & Aesthetic Parity

| Category | Mapbox GL JS | Google Maps Platform |
| :--- | :--- | :--- |
| **3D Rendering** | **Native WebGL/WebGPU.** Full camera control (tilt, rotate, skybox). Smooth transitions. | **Web-based 3D is newer (v3 Beta).** Harder to customize and skin for business aesthetics. |
| **Styling** | **Mapbox Studio.** Professional, "Italian Simplicity", dark/light modernist themes. | More rigid. Styling is done via JSON but often feels "Google-branded". |
| **CAD/BIM Integration** | High. Supports GeoJSON and custom 3D models (GLTF) natively in the map's coordinate space. | Moderate. Requires more boilerplate for 3D synchronization. |
| **Street View** | None native. (We currently bridge Google's JS API for this). | **Native.** The gold standard for global street-level imagery. |

## 3. The "Root Cause" of System Sustainability

By moving to Mapbox, we have:
1.  **Reduced API overhead**: We only call the Google API for Street View when explicitly needed, rather than loading the heavy Google Maps JS engine for every site view.
2.  **Lower Latency**: Mapbox's vector tiles are lighter than Google's 3D Tiles, leading to faster initial "wows" for the user.
3.  **Modern Codebase**: Using `react-map-gl` provides a more declarative, React-native experience than the older Google Maps wrapper patterns.

## 4. Final Verdict

**Is our system cheaper now?**
**Yes.** We have moved the most frequent "Map Load" operations to a higher free-tier platform and eliminated the potential for astronomical costs associated with 3D building visualization in the Google ecosystem.

**Recommendation**: Stay with Mapbox for the 3D Urban Analysis and only use Google as a specialized "data provider" for Street View and Geocoding.
