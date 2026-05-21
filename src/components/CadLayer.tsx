import { useCadStore } from '../store/store';
import { Line, Text } from '@react-three/drei';
import * as THREE from 'three';
import { useMemo } from 'react';

export function CadLayer() {
    const cadElementsDict = useCadStore(s => s.graph.elements.cad_elements);
    const cadElements = useMemo(() => Object.values(cadElementsDict), [cadElementsDict]);

    const layers = useCadStore(s => s.graph.layers);

    console.log(`CAD DEBUG: CadLayer rendering ${cadElements.length} elements`);

    return (
        <group>
            {cadElements.map((el) => {
                const layer = layers[el.layerId];
                if (!layer || !layer.visible) return null;

                const color = layer.color;

                if (el.type === 'cad_text') {
                    return (
                        <Text
                            key={el.id}
                            position={new THREE.Vector3(...el.position)}
                            color={color}
                            fontSize={el.fontSize}
                            anchorX="left"
                            anchorY="bottom"
                            rotation={[-Math.PI / 2, 0, 0]} // Flatten on ground (XZ plane) if needed, or billboard
                        // Since we rotate everything to XZ plane in store, text should probably lie flat?
                        // Let's assume billboard for readability or flat.
                        // Given it's CAD, usually flat on the drawing plane.
                        // Our store rotates everything: x->x, y->z, z->-y.
                        // So original XY plane is now XZ.
                        // Text needs to be rotated -90 deg on X axis to lie flat on XZ.
                        >
                            {el.text}
                        </Text>
                    );
                }

                if (el.type === 'cad_line') {
                    return (
                        <Line
                            key={el.id}
                            points={[el.start, el.end] as any}
                            color={color}
                            lineWidth={1}
                        />
                    );
                }

                if (el.type === 'cad_polyline') {
                    return (
                        <Line
                            key={el.id}
                            points={el.closed ? [...el.points, el.points[0]] : el.points as any}
                            color={color}
                            lineWidth={1}
                        />
                    );
                }

                if (el.type === 'cad_circle') {
                    // Discretize Circle
                    const points = [];
                    const segments = 32;
                    for (let i = 0; i <= segments; i++) {
                        const theta = (i / segments) * Math.PI * 2;
                        points.push([
                            el.center[0] + Math.cos(theta) * el.radius,
                            el.center[1] + Math.sin(theta) * el.radius,
                            el.center[2]
                        ]);
                    }
                    return (
                        <Line
                            key={el.id}
                            points={points as any}
                            color={color}
                            lineWidth={1}
                        />
                    );
                }

                if (el.type === 'cad_arc') {
                    // Discretize Arc
                    const points = [];
                    const segments = 16;
                    // Angles are usually in degrees from backend, check ezdxf docs or debug logic. 
                    // ezdxf uses degrees. Three.js uses radians.
                    // Let's assume degrees for now as per likely ezdxf default, but check dwg_service.
                    // dwg_service passes e.dxf.start_angle directly. ezdxf is degrees.
                    const startRad = THREE.MathUtils.degToRad(el.startAngle);
                    let endRad = THREE.MathUtils.degToRad(el.endAngle);

                    if (endRad <= startRad) {
                        endRad += Math.PI * 2;
                    }

                    for (let i = 0; i <= segments; i++) {
                        const t = i / segments;
                        const theta = startRad + t * (endRad - startRad);
                        points.push([
                            el.center[0] + Math.cos(theta) * el.radius,
                            el.center[1] + Math.sin(theta) * el.radius,
                            el.center[2]
                        ]);
                    }

                    return (
                        <Line
                            key={el.id}
                            points={points as any}
                            color={color}
                            lineWidth={1}
                        />
                    );
                }

                if (el.type === 'cad_face') {
                    return <CadFace key={el.id} el={el} color={color} />;
                }

                return null;
            })}
        </group>
    );
}

function CadFace({ el, color }: { el: any, color: string }) {
    const geometry = useMemo(() => {
        const pts = el.points;
        const vertices = [];

        if (pts.length >= 3) {
            // Triangle 1
            vertices.push(...pts[0], ...pts[1], ...pts[2]);

            // Triangle 2 (if 4 distinct points)
            if (pts.length === 4) {
                const p2 = pts[2];
                const p3 = pts[3];
                if (p2[0] !== p3[0] || p2[1] !== p3[1] || p2[2] !== p3[2]) {
                    vertices.push(...pts[0], ...pts[2], ...pts[3]);
                }
            }
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
        geo.computeVertexNormals();
        return geo;
    }, [el.points]);

    return (
        <mesh geometry={geometry} castShadow receiveShadow>
            <meshStandardMaterial
                color={color}
                side={THREE.DoubleSide}
                transparent={true}
                opacity={0.8}
            />
            <lineSegments>
                <edgesGeometry args={[geometry]} />
                <lineBasicMaterial color="#000" opacity={0.3} transparent />
            </lineSegments>
        </mesh>
    );
}
