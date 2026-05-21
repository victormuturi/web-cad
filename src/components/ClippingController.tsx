
import { useRef } from 'react';
import { TransformControls } from '@react-three/drei';
import * as THREE from 'three';

interface ClippingControllerProps {
    position: [number, number, number];
    clipLevel: number;
    setClipLevel: (level: number) => void;
}

export function ClippingController({ position, clipLevel, setClipLevel }: ClippingControllerProps) {
    const meshRef = useRef<THREE.Mesh>(null);

    const handleChange = () => {
        if (meshRef.current) {
            setClipLevel(meshRef.current.position.y);
        }
    };

    return (
        <group position={[position[0], 0, position[2]]}>
            {/* TransformControls driving the clip level */}
            {/* We need the controls to actually move the mesh, and we read the mesh Y to set clip level */}
            {/* However, the mesh Y needs to stay in sync. */}
            {/* TransformControls alters the object position directly. */}

            {/* Note: We render the mesh at `clipLevel` Y. */}
            {/* But TransformControls will attach to it. */}

            <TransformControls
                object={meshRef as any}
                mode="translate"
                showX={false}
                showZ={false}
                translationSnap={0.1}
                onObjectChange={handleChange}
            />

            <mesh
                ref={meshRef}
                position={[0, clipLevel, 0]}
                rotation={[0, 0, 0]}
            >
                {/* Visual representation of the clipping plane edge */}
                <boxGeometry args={[4, 0.05, 0.05]} />
                <meshStandardMaterial color="cyan" emissive="cyan" emissiveIntensity={0.8} />
            </mesh>

            {/* Optional: Transparent plane to show the cut surface area? */}
            <mesh position={[0, clipLevel, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[20, 20]} />
                <meshBasicMaterial color="cyan" transparent opacity={0.1} side={THREE.DoubleSide} />
            </mesh>
        </group>
    );
}
