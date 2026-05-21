import { useMemo } from 'react';
import { useAnalysisStore } from '../store/analysisStore';
import * as THREE from 'three';
import { Extrude } from '@react-three/drei';
import { latLngToWebMercator } from '../utils/projection';

interface MorphologyLayerProps {
    mode: 'type' | 'age' | 'typology';
    targetYear?: number;
}

export function MorphologyLayer({ mode, targetYear }: MorphologyLayerProps) {
    const { siteContext, mapCenter } = useAnalysisStore();

    const buildings = useMemo(() => {
        if (!siteContext?.footprints) return [];

        const footprints = siteContext.footprints;
        if (footprints.length === 0) return [];

        // Reference point (Map Center)
        const centerCoords = mapCenter || footprints[0].points[0];
        const centerProj = latLngToWebMercator(centerCoords.lat, centerCoords.lng);

        return footprints.map((fp, index) => {
            if (!fp.points || fp.points.length < 3) return null;

            // --- Historical Filtering (Time Machine) ---
            // If targetYear is set, hide buildings built strictly AFTER that year.
            // Assuming 'year_built' is available (fetched from backend).
            // Parse year: could be string like "1990", "1990-01-01", "approx 1900"
            const fpData = fp as any;
            let year = 0;
            if (fpData.year_built) {
                // simple parsing for 4 digits
                const match = String(fpData.year_built).match(/(\d{4})/);
                if (match) year = parseInt(match[0]);
            }

            if (targetYear && year > targetYear) {
                return null;
            }
            // -------------------------------------------


            const shape = new THREE.Shape();

            fp.points.forEach((p: { lat: number, lng: number }, i: number) => {
                const proj = latLngToWebMercator(p.lat, p.lng);
                const x = proj.x - centerProj.x;
                const z = -(proj.y - centerProj.y);

                if (i === 0) shape.moveTo(x, z);
                else shape.lineTo(x, z);
            });
            shape.closePath();

            // Height
            let height = 6;
            if (fp.height) {
                height = typeof fp.height === 'number' ? fp.height : parseFloat(fp.height);
            } else if (fp.levels) {
                const levels = typeof fp.levels === 'number' ? fp.levels : parseInt(fp.levels);
                height = levels * 3.5;
            }

            // --- COLORING STRATEGY ---
            let color = '#d4d4d8'; // Default grey

            if (mode === 'type' || mode === 'typology') {
                const type = (fpData.type || 'yes').toLowerCase();
                const use = (fpData.use || '').toLowerCase();

                if (type.includes('residential') || type.includes('apartment') || type.includes('house')) color = '#fcd34d'; // Amber/Yellow (Res)
                else if (type.includes('commercial') || type.includes('retail') || type.includes('shop') || use.includes('shop')) color = '#f87171'; // Red (Com)
                else if (type.includes('office')) color = '#60a5fa'; // Blue (Office)
                else if (type.includes('industrial') || type.includes('warehouse')) color = '#a855f7'; // Purple (Ind)
                else if (type.includes('school') || type.includes('university') || type.includes('education')) color = '#34d399'; // Green (Edu)
                else if (type.includes('civic') || type.includes('public')) color = '#fbbf24'; // Orange

                // Fallback for mixed/unknown but likely residential based on shape size? (grain analysis)
                // Leaving as gray for now if unknown.
            }
            else if (mode === 'age') {
                if (year === 0) {
                    color = '#e4e4e7'; // Unknown age: Lightest gray
                } else {
                    // Color Ramp by Decade
                    // Oldest (Deep Brown) -> Newest (vibrant cyan/white?)
                    // Or standard historic ramp:
                    // Pre-1900: #78350f (Dark Oak)
                    // 1900-1940: #b45309 (Amber)
                    // 1940-1980: #6b7280 (Gray/Concrete)
                    // 1980-2020: #3b82f6 (Blue/Glass)
                    // 2020+: #06b6d4 (Cyan)

                    if (year < 1900) color = '#78350f';
                    else if (year < 1940) color = '#b45309';
                    else if (year < 1970) color = '#71717a';
                    else if (year < 2000) color = '#3b82f6';
                    else color = '#06b6d4';
                }
            }

            return {
                id: index,
                shape,
                height,
                color,
                position: [0, 0, 0]
            };
        }).filter(Boolean);

    }, [siteContext, mapCenter, mode, targetYear]);

    return (
        <group>
            {buildings.map((b: any) => (
                <group key={b.id} position={b.position}>
                    <Extrude
                        args={[b.shape, { depth: b.height, bevelEnabled: false }]}
                        rotation={[-Math.PI / 2, 0, 0]}
                        castShadow
                        receiveShadow
                    >
                        <meshStandardMaterial color={b.color} />
                    </Extrude>

                    {/* Optional: Add outline or edges for definition */}
                </group>
            ))}
        </group>
    );
}
