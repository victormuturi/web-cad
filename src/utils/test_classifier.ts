import * as THREE from 'three';
import { ArchitecturalClassifier } from './ArchitecturalClassifier';

// Mock Scene Setup
const scene = new THREE.Group();

// 1. Floor (Level 0)
const floor = new THREE.Mesh(
    new THREE.BoxGeometry(10, 0.2, 10),
    new THREE.MeshBasicMaterial()
);
floor.position.set(0, 0, 0);
floor.name = "Floor_Mesh";
scene.add(floor);

// 2. Wall (Level 0)
const wall = new THREE.Mesh(
    new THREE.BoxGeometry(5, 3.0, 0.2),
    new THREE.MeshBasicMaterial()
);
wall.position.set(0, 1.5, -5);
wall.name = "Wall_Mesh";
scene.add(wall);

// 3. Roof (Level 3)
const roof = new THREE.Mesh(
    new THREE.BoxGeometry(10, 0.2, 10),
    new THREE.MeshBasicMaterial()
);
roof.position.set(0, 3.1, 0); // Slightly above wall
roof.name = "Roof_Mesh";
scene.add(roof);

// Run Classifier
// Run Classifier
console.log("Running Test Analysis...");
(async () => {
    const classifier = new ArchitecturalClassifier(scene);
    const results = await classifier.analyze();

    console.log("\nResults:");
    results.forEach((res, uuid) => {
        const mesh = scene.getObjectByProperty('uuid', uuid);
        console.log(`- ${mesh?.name}: ${res.category} (conf: ${res.confidence})`);
    });
})();
