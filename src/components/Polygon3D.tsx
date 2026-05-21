
import { useEffect, useState, memo } from 'react';
import type { Polygon } from '../types/schema';
import { useCadStore } from '../store/store';
import { TransformControls } from '@react-three/drei';
import * as THREE from 'three';

interface Polygon3DProps {
    polygon: Polygon;
    isSelected: boolean;
    onSelect: (id: string, multi: boolean) => void;
}

export const Polygon3D = memo(function Polygon3D({ polygon, isSelected, onSelect }: Polygon3DProps) {
    // Use state instead of ref to allow re-render on mount for TransformControls
    const [mesh, setMesh] = useState<THREE.Mesh | null>(null);
    const { updatePolygon } = useCadStore();
    const [transformMode, setTransformMode] = useState<'translate' | 'rotate' | 'scale'>('translate');

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (!isSelected) return;
            switch (e.key.toLowerCase()) {
                case 't': setTransformMode('translate'); break;
                case 'r': setTransformMode('rotate'); break;
                case 's': setTransformMode('scale'); break;
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isSelected]);

    // Update mesh transform when store changes (if not being dragged)
    // We rely on R3F reactivity mostly, but initial install needs to be correct.

    // Geometry factory
    const getGeometry = () => {
        switch (polygon.shape) {
            case 'CUBE': return <boxGeometry args={[1, 1, 1]} />;
            case 'SPHERE': return <sphereGeometry args={[0.6, 32, 32]} />;
            case 'CYLINDER': return <cylinderGeometry args={[0.5, 0.5, 1, 32]} />;
            case 'PYRAMID': return <coneGeometry args={[0.7, 1, 4]} />;
            case 'CONE': return <coneGeometry args={[0.5, 1, 32]} />;
            case 'TORUS': return <torusGeometry args={[0.5, 0.2, 16, 100]} />;
            case 'PLANE': return <planeGeometry args={[2, 2]} />;
            default: return <boxGeometry />;
        }
    };

    // Update store on transform end
    const handleTransformChange = () => {
        if (mesh) {
            const position = mesh.position.toArray();
            const rotation = mesh.rotation.toArray().slice(0, 3) as [number, number, number];
            const scale = mesh.scale.toArray();

            updatePolygon(polygon.id, {
                position: position,
                rotation: rotation,
                scale: scale
            });
        }
    };

    return (
        <>
            {isSelected && mesh ? (
                <TransformControls
                    key={mesh.uuid} // Force remount on mesh change
                    object={mesh}
                    mode={transformMode}
                    onMouseUp={handleTransformChange}
                />
            ) : null}

            <mesh
                ref={setMesh} // Callback ref to set state
                position={polygon.position}
                rotation={polygon.rotation}
                scale={polygon.scale}
                onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelect(polygon.id, e.shiftKey);
                }}
                userData={{ windBlocker: true }}
                castShadow
                receiveShadow
            >
                {getGeometry()}
                <meshStandardMaterial
                    color={isSelected ? '#f39c12' : polygon.color}
                    transparent={polygon.shape === 'PLANE'}
                    opacity={polygon.shape === 'PLANE' ? 0.5 : 1}
                    side={THREE.DoubleSide}
                />
            </mesh>
        </>
    );
});
