import { useMemo } from 'react';
import { useAnalysisStore } from '../store/analysisStore';
import * as THREE from 'three';
import { Extrude } from '@react-three/drei';
import { latLngToWebMercator } from '../utils/projection';

export function BuildingsLayer() {
    const { siteContext, isWindAnalysisEnabled, mapCenter } = useAnalysisStore();

    const buildings = useMemo(() => {
        if (!siteContext?.footprints) return [];

        const footprints = siteContext.footprints;
        if (footprints.length === 0) return [];

        // Reference point (Map Center)
        const centerCoords = mapCenter || footprints[0].points[0];
        const centerProj = latLngToWebMercator(centerCoords.lat, centerCoords.lng);

        return footprints.map((fp, index) => {
            if (!fp.points || fp.points.length < 3) return null;

            const shape = new THREE.Shape();

            fp.points.forEach((p: { lat: number, lng: number }, i: number) => {
                const proj = latLngToWebMercator(p.lat, p.lng);

                // Relative to map center
                const x = proj.x - centerProj.x;
                // In 3D: +Z is South, -Z is North. Web Mercator +Y is North.
                // So Z = -(Y_point - Y_center)
                const z = -(proj.y - centerProj.y);

                if (i === 0) shape.moveTo(x, z);
                else shape.lineTo(x, z);
            });
            shape.closePath();

            // Height - handle string/number mixed types from JSON
            let height = 6;
            if (fp.height) {
                height = typeof fp.height === 'number' ? fp.height : parseFloat(fp.height);
            } else if (fp.levels) {
                const levels = typeof fp.levels === 'number' ? fp.levels : parseInt(fp.levels);
                height = levels * 3.5;
            }

            // Color Palette based on building type/material
            let color = '#d4d4d8'; // Light gray (Zinc/Concrete)

            // Random variation for visual separation
            const randomGray = 200 + (index % 5) * 10;
            color = `rgb(${randomGray}, ${randomGray}, ${randomGray})`;

            // Cast to any to access potential extra properties from JSON
            const fpData = fp as any;

            if (fpData.material === 'brick') color = '#ca8a6b';
            if (fpData.material === 'glass') color = '#93c5fd';
            if (fp.levels) {
                const levels = typeof fp.levels === 'number' ? fp.levels : parseInt(fp.levels);
                if (levels > 5) color = '#e5e7eb'; // Tall buildings lighter
                if (levels > 20) color = '#f3f4f6';
            }
            if (fpData.historic) color = '#d97706'; // Gold/Amber for historic

            return {
                id: index,
                shape,
                height,
                color,
                position: [0, 0, 0] // Vertices are already offset
            };
        }).filter(Boolean);

    }, [siteContext, mapCenter]);

    // Only show in analysis mode (or whenever desired)
    // The user said "when sustainability panel on... 3d buildings show".
    // DEBUG: User requested to disable this mesh to see the map buildings/shadows clearly.
    return null; // Force disable for debug
    if (!isWindAnalysisEnabled) return null;

    return (
        <group>
            {buildings.map((b: any) => (
                <group key={b.id} position={b.position}>
                    <Extrude
                        args={[b.shape, { depth: b.height, bevelEnabled: false }]}
                        rotation={[-Math.PI / 2, 0, 0]} // Rotate to stand up on XZ plane
                        castShadow
                        receiveShadow
                    >
                        <meshStandardMaterial color={b.color} />
                    </Extrude>
                    {/* Roof edge or details? */}
                </group>
            ))}
        </group>
    );
}
