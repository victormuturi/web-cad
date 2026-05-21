import React, { useEffect, useRef, useState } from 'react';

export function WireframeGlobe() {
    const [rotation, setRotation] = useState(0);
    const requestRef = useRef<number | null>(null);
    const isDragging = useRef(false);
    const lastX = useRef(0);

    // Auto-rotation speed
    const [speed, setSpeed] = useState(0.2);

    const animate = () => {
        setRotation(prev => prev + speed);
        requestRef.current = requestAnimationFrame(animate);
    };

    useEffect(() => {
        requestRef.current = requestAnimationFrame(animate);
        return () => cancelAnimationFrame(requestRef.current!);
    }, [speed]);

    // Handle Manual Rotation
    const handleMouseDown = (e: React.MouseEvent) => {
        isDragging.current = true;
        lastX.current = e.clientX;
        setSpeed(0); // Stop auto-rotate on drag
    };

    const handleMouseMove = (e: React.MouseEvent) => {
        if (!isDragging.current) return;
        const delta = e.clientX - lastX.current;
        setRotation(prev => prev + delta * 0.5);
        lastX.current = e.clientX;
    };

    const handleMouseUp = () => {
        isDragging.current = false;
        setSpeed(0.2); // Resume auto-rotate
    };

    // --- Globe Math ---
    const RADIUS = 140;
    const CENTER = 200;

    // Generate Lat/Lng Lines
    const generateLines = () => {
        const lines: React.ReactNode[] = [];
        const rad = (deg: number) => (deg * Math.PI) / 180;
        const rotRad = rad(rotation);

        // Project 3D point to 2D
        const project = (lat: number, lng: number): [number, number, number] | null => {
            const phi = rad(90 - lat);
            const theta = rad(lng) + rotRad;

            const x = RADIUS * Math.sin(phi) * Math.cos(theta);
            const z = RADIUS * Math.sin(phi) * Math.sin(theta);
            const y = RADIUS * Math.cos(phi);

            // Simple perspective projection (optional, but 3D looks better)
            // But for a pure conceptual wireframe, orthographic (just x,y) is fine if Z is depth
            return [CENTER + x, CENTER - y, z];
        };

        // Longitudes (Meridians)
        for (let i = 0; i < 360; i += 30) {
            let path = "";


            for (let lat = -90; lat <= 90; lat += 5) {
                const p = project(lat, i);
                if (p) {
                    const [px, py] = p;
                    // if (pz > 0) visible = true; // Front facing check (unused for now)

                    // Move to start
                    if (lat === -90) path += `M ${px} ${py} `;
                    else path += `L ${px} ${py} `;
                }
            }
            // Draw only if part of it is front-facing (simple culling)
            lines.push(
                <path
                    key={`long-${i}`}
                    d={path}
                    stroke="#3b82f6"
                    strokeWidth={1}
                    fill="none"
                    opacity={0.3} // Back-facing lines could be dimmed instead of hidden for full wireframe
                />
            );
        }

        // Latitudes (Parallels)
        for (let lat = -60; lat <= 60; lat += 20) {
            let path = "";
            for (let lng = 0; lng <= 360; lng += 5) {
                const p = project(lat, lng);
                if (p) {
                    const [px, py] = p;
                    if (lng === 0) path += `M ${px} ${py} `;
                    else path += `L ${px} ${py} `;
                }
            }
            lines.push(
                <path
                    key={`lat-${lat}`}
                    d={path}
                    stroke="#3b82f6"
                    strokeWidth={1}
                    fill="none"
                    opacity={0.3}
                />
            );
        }

        return lines;
    };

    // Points
    const generatePoints = () => {
        const pointsData = [
            { lat: 40.7128, lng: -74.0060 }, // NY
            { lat: 51.5074, lng: -0.1278 }, // London
            { lat: 35.6895, lng: 139.6917 }, // Tokyo
            { lat: -33.8688, lng: 151.2093 }, // Sydney
            { lat: 1.3521, lng: 103.8198 }, // Singapore
            { lat: 25.2048, lng: 55.2708 }, // Dubai
        ];

        return pointsData.map((pt, i) => {
            const rad = (deg: number) => (deg * Math.PI) / 180;
            const rotRad = rad(rotation);
            const phi = rad(90 - pt.lat);
            const theta = rad(pt.lng) + rotRad;

            const x = RADIUS * Math.sin(phi) * Math.cos(theta);
            const z = RADIUS * Math.sin(phi) * Math.sin(theta);
            const y = RADIUS * Math.cos(phi);

            // Only show if on front side
            if (z < 0) return null;

            return (
                <g key={i}>
                    <circle cx={CENTER + x} cy={CENTER - y} r={4} fill="#60a5fa" fillOpacity={0.8} />
                    <circle cx={CENTER + x} cy={CENTER - y} r={8} stroke="#60a5fa" strokeOpacity={0.3} strokeWidth={1} />
                </g>
            );
        });
    };

    return (
        <div
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            style={{
                cursor: isDragging.current ? 'grabbing' : 'grab',
                width: 400,
                height: 400,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                userSelect: 'none' // Prevent selection while dragging
            }}
        >
            <svg width="400" height="400" viewBox="0 0 400 400">
                <defs>
                    <filter id="glow">
                        <feGaussianBlur stdDeviation="2.5" result="coloredBlur" />
                        <feMerge>
                            <feMergeNode in="coloredBlur" />
                            <feMergeNode in="SourceGraphic" />
                        </feMerge>
                    </filter>
                </defs>

                {/* Globe Circle Background */}
                <circle cx={CENTER} cy={CENTER} r={RADIUS} fill="#0a0a0a" fillOpacity={0.5} stroke="#333" strokeWidth={1} />

                {generateLines()}
                {generatePoints()}

                {/* Outer decorative ring */}
                <circle cx={CENTER} cy={CENTER} r={RADIUS + 20} stroke="#3b82f6" strokeWidth={1} strokeOpacity={0.1} strokeDasharray="4 4" />
            </svg>
        </div>
    );
}
