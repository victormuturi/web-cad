/* eslint-disable no-restricted-globals */

// Define the incoming message types
type WorkerMessage =
    | { type: 'PROCESS_RAW_ENTITIES'; payload: any[] }
    | { type: 'CLEAR_DATA'; payload?: never };

// Define the outgoing message types
export type WorkerResponse =
    | { type: 'RAW_LINES_PROCESSED'; payload: Float32Array }
    | { type: 'RAW_FACES_PROCESSED'; payload: { positions: Float32Array; normals: Float32Array }[] }
    | { type: 'ERROR'; payload: string };

self.onmessage = (e: MessageEvent<WorkerMessage>) => {
    const data = e.data;

    try {
        if (data.type === 'PROCESS_RAW_ENTITIES') {
            processRawEntities(data.payload);
        } else if (data.type === 'CLEAR_DATA') {
            // Optional: clear any internal state if needed
        }
    } catch (error: any) {
        // @ts-ignore
        self.postMessage({ type: 'ERROR', payload: error.message });
    }
};

function processRawEntities(rawEntities: any[]) {
    // 1. Process Lines
    const lineVertices: number[] = [];

    rawEntities.forEach(e => {
        if (e.type === 'LINE' || e.type === 'LWPOLYLINE') {
            const pts = e.points || e.vertices; // Support both

            if (e.type === 'LINE') {
                if (e.start && e.end) {
                    // THREE.Vector3(e.start[0], e.start[2] || 0, -e.start[1])
                    lineVertices.push(e.start[0], e.start[2] || 0, -e.start[1]);
                    lineVertices.push(e.end[0], e.end[2] || 0, -e.end[1]);
                }
            } else if (e.type === 'LWPOLYLINE' && pts) {
                for (let i = 0; i < pts.length - 1; i++) {
                    lineVertices.push(pts[i][0], 0, -pts[i][1]);
                    lineVertices.push(pts[i + 1][0], 0, -pts[i + 1][1]);
                }
                if (e.closed && pts.length > 0) {
                    lineVertices.push(pts[pts.length - 1][0], 0, -pts[pts.length - 1][1]);
                    lineVertices.push(pts[0][0], 0, -pts[0][1]);
                }
            }
        }
    });

    const lineBuffer = new Float32Array(lineVertices);

    // Transfer buffer to main thread
    // @ts-ignore - Worker postMessage signature
    (self as any).postMessage(
        { type: 'RAW_LINES_PROCESSED', payload: lineBuffer },
        [lineBuffer.buffer]
    );

    // 2. Process Faces (simple triangulation for 3DFACE)
    const mergedFacePositions: number[] = [];

    rawEntities.forEach(e => {
        if (e.type === '3DFACE') {
            const pts = e.points || e.vertices;
            if (pts && pts.length >= 3) {
                // Quad to Triangles
                // 0, 1, 2
                mergedFacePositions.push(pts[0][0], pts[0][2], -pts[0][1]);
                mergedFacePositions.push(pts[1][0], pts[1][2], -pts[1][1]);
                mergedFacePositions.push(pts[2][0], pts[2][2], -pts[2][1]);

                if (pts.length === 4) {
                    // 0, 2, 3
                    mergedFacePositions.push(pts[0][0], pts[0][2], -pts[0][1]);
                    mergedFacePositions.push(pts[2][0], pts[2][2], -pts[2][1]);
                    mergedFacePositions.push(pts[3][0], pts[3][2], -pts[3][1]);
                }
            }
        }
    });

    const faceBuffer = new Float32Array(mergedFacePositions);

    // @ts-ignore - Worker postMessage signature
    (self as any).postMessage(
        { type: 'RAW_FACES_PROCESSED', payload: [{ positions: faceBuffer, normals: new Float32Array(0) }] },
        [faceBuffer.buffer]
    );
}
