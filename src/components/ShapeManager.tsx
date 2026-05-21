
import { Plane, DoubleSide } from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import { TransformControls } from '@react-three/drei';

export type ShapeData = {
    id: string;
    type: 'cube' | 'sphere' | 'cylinder';
    position: [number, number, number];
    color: string;
};

interface ShapeManagerProps {
    shapes: ShapeData[];
    selectedId: string | null;
    onSelect: (id: string | null) => void;
    clipLevel?: number; // kept for compatibility if needed
    globalClippingPlanes: Plane[];
}

export function ShapeManager({ shapes, selectedId, onSelect, globalClippingPlanes }: ShapeManagerProps) {
    return (
        <group>
            {shapes.map((shape) => (
                <ShapeItem
                    key={shape.id}
                    shape={shape}
                    isSelected={shape.id === selectedId}
                    onSelect={onSelect}
                    clippingPlanes={globalClippingPlanes}
                />
            ))}
        </group>
    );
}

function ShapeItem({ shape, isSelected, onSelect, clippingPlanes }: {
    shape: ShapeData;
    isSelected: boolean;
    onSelect: (id: string | null) => void;
    clippingPlanes: Plane[];
}) {
    const handleClick = (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        onSelect(shape.id);
    };

    const color = isSelected ? '#646cff' : shape.color;

    return (
        <group position={shape.position} onClick={handleClick}>
            {/* 
          Transform Controls Wrapper
          If selected, we wrap the mesh group with Transform Controls?
          No, TransformControls must be a sibling or have 'object' prop.
          Best way in R3F: <TransformControls><mesh ... /></TransformControls>
      */}
            {isSelected ? (
                <TransformControls mode="translate">
                    <ShapeMesh type={shape.type} color={color} clippingPlanes={clippingPlanes} />
                </TransformControls>
            ) : (
                <ShapeMesh type={shape.type} color={color} clippingPlanes={clippingPlanes} />
            )}
        </group>
    );
}

function ShapeMesh({ type, color, clippingPlanes }: { type: ShapeData['type'], color: string, clippingPlanes: Plane[] }) {
    const commonMatProps = {
        color,
        clippingPlanes,
        clipShadows: true,
        side: DoubleSide
    };

    if (type === 'cube') {
        return (
            <mesh castShadow receiveShadow>
                <boxGeometry args={[1, 1, 1]} />
                <meshStandardMaterial {...commonMatProps} />
            </mesh>
        );
    }
    if (type === 'sphere') {
        return (
            <mesh castShadow receiveShadow>
                <sphereGeometry args={[0.5, 32, 32]} />
                <meshStandardMaterial {...commonMatProps} />
            </mesh>
        );
    }
    if (type === 'cylinder') {
        return (
            <mesh castShadow receiveShadow>
                <cylinderGeometry args={[0.5, 0.5, 1, 32]} />
                <meshStandardMaterial {...commonMatProps} />
            </mesh>
        );
    }
    return null;
}
