import { useRef, useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { InstancedMesh, Object3D, Vector3, Raycaster } from 'three';

import { useAnalysisStore } from '../store/analysisStore';

const PARTICLE_COUNT = 10; // Ultra-light for max responsiveness
const BOUNDS = 60;
const PARTICLE_SPEED = 0.2;

export function WindEffect() {
    const { isWindAnalysisEnabled, windDirection, windSpeed } = useAnalysisStore();

    const meshRef = useRef<InstancedMesh>(null);
    const dummy = useMemo(() => new Object3D(), []);

    // Particle state
    const particles = useMemo(() => {
        const temp = [];
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            temp.push({
                position: new Vector3(
                    (Math.random() - 0.5) * BOUNDS,
                    Math.random() * 20, // Height
                    (Math.random() - 0.5) * BOUNDS
                ),
                speed: (Math.random() * 0.5 + 0.5) * PARTICLE_SPEED,
                offset: Math.random() * 100, // Random start time offset
                active: true
            });
        }
        return temp;
    }, []);

    const raycaster = useMemo(() => new Raycaster(), []);
    const windVector = useMemo(() => new Vector3(), []);

    // Update wind vector based on direction
    useEffect(() => {
        // Wind coming FROM windDirection. 
        // If wind is North (0 deg/360), it comes from (0,0,-Z) -> blows SOUTH (+Z)?
        // Let's align with Compass: 0 = North.
        // We want particles to move AWAY from the source.
        // 0 deg = Wind FROM North -> Blowing SOUTH (0, 0, 1)
        // 90 deg = Wind FROM East -> Blowing WEST (-1, 0, 0)
        // 180 deg = Wind FROM South -> Blowing NORTH (0, 0, -1)
        // 270 deg = Wind FROM West -> Blowing EAST (1, 0, 0)

        const rad = (windDirection) * (Math.PI / 180);

        // x = sin(rad), z = cos(rad) for "FROM" direction
        // Flow direction is opposite
        // flowX = -Math.sin(rad)
        // flowZ = -Math.cos(rad)

        windVector.set(
            -Math.sin(rad),
            0,
            -Math.cos(rad)
        ).normalize();

    }, [windDirection]);

    // Optimization: Store interactable objects in a ref, update periodically
    const interactablesRef = useRef<Object3D[]>([]);
    const lastSceneUpdateRef = useRef(0);

    useFrame((state) => {
        if (!meshRef.current || !isWindAnalysisEnabled) {
            if (meshRef.current) meshRef.current.visible = false;
            return;
        }
        meshRef.current.visible = true;

        const time = state.clock.getElapsedTime();

        // 1. Throttle Scene Traversal (e.g., once every 2 seconds)
        if (time - lastSceneUpdateRef.current > 2.0) {
            interactablesRef.current = [];

            // Optimization: Find the specific group we created in Scene.tsx
            const interactablesGroup = state.scene.getObjectByName('interactables');

            if (interactablesGroup) {
                interactablesGroup.traverse((child) => {
                    // Optimization: Only interact with explicitly tagged objects (Walls, Polygons)
                    if (child.userData.windBlocker === true && child.visible) {
                        interactablesRef.current.push(child);
                    }
                });
            } else {
                // Fallback if group not found yet (race condition on mount)
                // But do NOT traverse whole scene if possible to avoid crash.
            }

            lastSceneUpdateRef.current = time;
        }

        const effectiveSpeed = windSpeed * 0.5;

        // Re-use raycaster settings
        raycaster.far = 10;

        // Rate limit: Max checks per frame to prevent FPS drop
        let checksThisFrame = 0;
        const MAX_CHECKS_PER_FRAME = 5;

        // Pre-allocate working vectors to avoid GC
        const checkPos = new Vector3();
        const rayStart = new Vector3();
        const rayDir = new Vector3(0, -1, 0);

        particles.forEach((particle, i) => {
            // Move particle
            particle.position.addScaledVector(windVector, particle.speed * effectiveSpeed);

            // Wrap around bounds
            if (particle.position.x > BOUNDS / 2) particle.position.x = -BOUNDS / 2;
            if (particle.position.x < -BOUNDS / 2) particle.position.x = BOUNDS / 2;
            if (particle.position.z > BOUNDS / 2) particle.position.z = -BOUNDS / 2;
            if (particle.position.z < -BOUNDS / 2) particle.position.z = BOUNDS / 2;
            if (particle.position.y < 0) particle.position.y = 20;

            if (
                particle.position.y < 15 &&
                interactablesRef.current.length > 0 &&
                checksThisFrame < MAX_CHECKS_PER_FRAME
            ) {
                // Raycast even less frequently (reduced from 0.1 to 0.05)
                if (Math.random() < 0.05) {
                    checksThisFrame++;

                    // Raycast down slightly ahead of particle
                    checkPos.copy(particle.position).add(windVector);
                    rayStart.set(checkPos.x, checkPos.y + 5, checkPos.z);

                    // Raycast DOWN to find obstacles
                    raycaster.set(rayStart, rayDir);

                    const hits = raycaster.intersectObjects(interactablesRef.current, false);
                    if (hits.length > 0) {
                        const hitY = hits[0].point.y;
                        if (hitY > particle.position.y - 2) {
                            particle.position.y += 0.4; // Lift
                        }
                    }
                }
            }

            // Update Instance
            dummy.position.copy(particle.position);

            // Orient to wind
            dummy.lookAt(
                particle.position.x + windVector.x,
                particle.position.y + windVector.y,
                particle.position.z + windVector.z
            );

            dummy.scale.set(0.5, 0.1, 0.1); // Arrow/Line shape
            dummy.updateMatrix();
            meshRef.current?.setMatrixAt(i, dummy.matrix);
        });

        meshRef.current.instanceMatrix.needsUpdate = true;
    });

    if (!isWindAnalysisEnabled) return null;

    return (
        <instancedMesh ref={meshRef} args={[undefined, undefined, PARTICLE_COUNT]}>
            <boxGeometry args={[1, 1, 1]} /> {/* Stretched cube as streak */}
            <meshBasicMaterial color="#00d2ff" opacity={0.6} transparent />
        </instancedMesh>
    );
}
