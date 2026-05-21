import type { RoadFeature } from '../store/analysisStore';

export class VisualAnalysisService {
    /**
     * This service simulates the coordinates mapping and vision analysis.
     * It scans the pixels for the characteristic "Road Grey" ribbons and returns polylines.
     */

    static async performVisualScan(center: { lat: number, lng: number }): Promise<RoadFeature[]> {
        console.log("Starting OpenCV-accelerated visual scan for", center);

        // Define a bounding box around the center for the backend (approx 1km)
        const bbox = {
            north: center.lat + 0.005,
            south: center.lat - 0.005,
            east: center.lng + 0.005,
            west: center.lng - 0.005
        };

        try {
            const response = await fetch('/analyze/vision', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ bbox })
            });

            if (!response.ok) throw new Error('Backend vision analysis failed');

            const data = await response.json();
            console.log("OpenCV Analysis Results:", data);

            return data.results || [];
        } catch (err) {
            console.error("Visual analysis connection error:", err);
            // Fallback for demo stability if backend is unreachable
            return [];
        }
    }

    /**
     * Generates a request for the vision agent to identify roads in the current view.
     */
    static getVisionPrompt(bbox: string): string {
        return `Analyze the satellite imagery within the bounding box [${bbox}]. Detect grey/tan linear signatures (width 3-10m) and return as GeoJSON-style polylines.`;
    }
}
