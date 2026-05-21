
import { useMemo, memo } from 'react';
import type { Wall } from '../types/schema';
import { Vector3, Euler, DoubleSide } from 'three';
import type { Plane } from 'three';
import type { ThreeEvent } from '@react-three/fiber';

interface Wall3DProps {
    wall: Wall;
    isSelected: boolean;
    onSelect: (id: string, multi: boolean) => void;
    clippingPlanes: Plane[];
}

export const Wall3D = memo(function Wall3D({ wall, isSelected, onSelect, clippingPlanes }: Wall3DProps) {
    const { start, end, thickness, height } = wall;

    const { position, rotation, length } = useMemo(() => {
        const dx = end[0] - start[0];
        const dy = end[1] - start[1];
        const len = Math.sqrt(dx * dx + dy * dy);
        const angle = Math.atan2(dy, dx);

        // Midpoint in 2D
        const midX = (start[0] + end[0]) / 2;
        const midY = (start[1] + end[1]) / 2;

        // Map 2D (x,y) to 3D (x, y=height/2, z=-y)
        // Canvas2D Y goes UP in World Space.
        // In 3D Top View: X=Right, Z=Down (South).
        // So 2D Y maps to -Z.
        return {
            position: new Vector3(midX, height / 2, -midY),
            rotation: new Euler(0, -angle, 0), // -angle because Y in 2D space maps to -Z in 3D space
            length: len
        };
    }, [start, end, height]);

    const handleClick = (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        onSelect(wall.id, e.metaKey);
    };

    return (
        <mesh
            position={position}
            rotation={rotation}
            onPointerDown={handleClick}
            castShadow
            receiveShadow
            userData={{ windBlocker: true }}
        >
            <boxGeometry args={[length, height, thickness]} />
            <meshStandardMaterial
                color={isSelected ? '#ff9f43' : '#a0a0a0'}
                clippingPlanes={clippingPlanes}
                clipShadows
                side={DoubleSide}
            />
        </mesh>
    );
});
