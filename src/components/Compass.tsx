import React from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { Vector3 } from 'three';

export function Compass() {
    const { camera } = useThree();
    const compassRef = React.useRef<HTMLDivElement>(null);

    useFrame(() => {
        if (camera && compassRef.current) {
            // Get camera direction vector (projected on XZ plane)
            const dir = new Vector3();
            camera.getWorldDirection(dir);

            const angle = Math.atan2(dir.x, dir.z);

            // Direct DOM manipulation to avoid re-renders
            compassRef.current.style.transform = `rotate(${-angle}rad)`;
        }
    });

    const compassStyle: React.CSSProperties = {
        position: 'absolute',
        bottom: '40px',
        right: '40px',
        width: '80px',
        height: '80px',
        pointerEvents: 'none',
        zIndex: 100, // Ensure it's above other UI
    };

    return (
        <Html fullscreen style={{ pointerEvents: 'none' }}>
            <div style={compassStyle}>
                <div
                    ref={compassRef}
                    style={{
                        position: 'relative',
                        width: '100%',
                        height: '100%',
                        borderRadius: '50%',
                        background: 'rgba(20, 20, 20, 0.6)',
                        backdropFilter: 'blur(4px)',
                        border: '2px solid rgba(255, 255, 255, 0.2)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
                        // Transform is controlled by ref
                    }}
                >
                    {/* Compass Rose */}
                    <div style={{ position: 'absolute', top: 5, fontSize: 12, fontWeight: 'bold', color: '#ff6b6b' }}>N</div>
                    <div style={{ position: 'absolute', bottom: 5, fontSize: 12, fontWeight: 'bold', color: 'white' }}>S</div>
                    <div style={{ position: 'absolute', right: 8, fontSize: 12, fontWeight: 'bold', color: 'white' }}>E</div>
                    <div style={{ position: 'absolute', left: 8, fontSize: 12, fontWeight: 'bold', color: 'white' }}>W</div>

                    {/* Center Point */}
                    <div style={{ width: 4, height: 4, background: 'white', borderRadius: '50%' }} />
                </div>
            </div>
        </Html>
    );
}
