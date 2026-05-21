import React, { useState, useCallback } from 'react';
import { Upload, FileWarning, Loader2 } from 'lucide-react';
import { useUIStore } from '../store/uiStore';

interface DragDropZoneProps {
    onUpload: (data: any) => void;
}

export function DragDropZone({ onUpload }: DragDropZoneProps) {
    const [isDragging, setIsDragging] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const { setStatus } = useUIStore();


    const [success, setSuccess] = useState(false);

    const handleDragEnter = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
            setIsDragging(true);
        }
    }, []);

    const handleDragLeave = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setIsDragging(false);
    }, []);

    const handleDragOver = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
    }, []);

    const handleDrop = useCallback(async (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        // Keep dragging true to show loading/success
        setError(null);

        // Immediately stop showing the drop zone overlay
        setIsDragging(false);

        const files = e.dataTransfer.files;
        if (files.length === 0) {
            return;
        }

        const file = files[0];
        const ext = file.name.split('.').pop()?.toLowerCase();

        if (ext !== 'dxf' && ext !== 'dwg' && ext !== 'obj' && ext !== 'gltf' && ext !== 'glb') {
            setError("Please upload a .dxf, .dwg, .obj, .gltf, or .glb file.");
            return;
        }

        setIsLoading(true);
        setStatus("Importing CAD...");
        useUIStore.getState().logCommand(`[System] Importing CAD file: ${file.name}...`);

        // 1. Instant Local View (for GLB/GLTF/OBJ)
        if (ext === 'glb' || ext === 'gltf') {
            // Set initial status but ALLOW implicit fall-through to backend upload
            setIsLoading(true); // Keep loading true for the backend process
            setStatus("Visual Preview Ready.");
            useUIStore.getState().logCommand(`[System] Visual preview loaded.`);
        } else {
            setIsLoading(true);
            setStatus("Importing CAD...");
        }

        const formData = new FormData();
        formData.append('file', file);

        // 2. Async Background Process
        try {
            // Determine endpoint based on extension
            let endpoint = 'upload/dxf';
            if (ext === 'obj') endpoint = 'upload/obj';
            if (ext === 'gltf' || ext === 'glb') endpoint = 'upload/gltf';

            // Check if backend is running on 8000 (default FastAPI)
            useUIStore.getState().logCommand(`[System] Uploading to ${endpoint}...`);
            const response = await fetch(`/${endpoint}`, {
                method: 'POST',
                body: formData,
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({ detail: 'Unknown error' }));
                throw new Error(errorData.detail || 'Upload failed');
            }

            const data = await response.json();
            onUpload(data);
            useUIStore.getState().logCommand(`[System] Upload complete. Processed ${data.entities?.length || 0} entities.`);

            // Show Success
            setIsLoading(false);
            setSuccess(true);
            setStatus("Ready");
            setTimeout(() => {
                setSuccess(false);
                setIsDragging(false);
            }, 1500);

        } catch (err: any) {
            setIsLoading(false);
            console.error(err);
            setError(err.message || "Failed to upload file.");
            setStatus("Error importing file");
            useUIStore.getState().logCommand(`[System] Error: ${err.message || "Failed to upload file."}`);
        }
    }, [onUpload, setStatus]);

    // Global listener for drag enter on window? 
    // Usually it's better to wrap the app or have a fast overlay.
    // For now, we return null if not dragging or loading or error?
    // Actually we want to show the zone only when dragging or processing.

    // If we're not dragging and not loading and no error, we are invisible (pointer-events: none)
    // But we need to capture the *window* drag enter to show ourselves.
    // That usually requires a useEffect on window. 

    React.useEffect(() => {
        const handleWindowDragEnter = (e: DragEvent) => {
            if (e.dataTransfer?.types.includes('Files')) {
                setIsDragging(true);
            }
        };
        const handleWindowDragOver = (e: DragEvent) => {
            e.preventDefault(); // Critical to stop browser from opening file
        };
        const handleWindowDrop = (e: DragEvent) => {
            e.preventDefault(); // Critical to stop browser from opening file
            // We don't handle the drop here (the div handles it), but we must stop the window from handling it if the div missed it
            // Actually, if the drop happens outside our zone (which covers screen), we might want to catch it or let it fail gently.
            // But our zone covers 100% when dragging.
            setIsDragging(false);
        };

        window.addEventListener('dragenter', handleWindowDragEnter);
        window.addEventListener('dragover', handleWindowDragOver);
        window.addEventListener('drop', handleWindowDrop);

        return () => {
            window.removeEventListener('dragenter', handleWindowDragEnter);
            window.removeEventListener('dragover', handleWindowDragOver);
            window.removeEventListener('drop', handleWindowDrop);
        };
    }, []);


    // Only show the overlay if we are dragging a file or if there is an error to display.
    // We explicitly do NOT show the overlay for 'isLoading' or 'success' states anymore, 
    // as the user prefers a non-blocking experience (status bar handling).
    if (!isDragging && !error) return null;

    return (
        <div
            onDragEnter={handleDragEnter}
            onDragLeave={handleDragLeave}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            onClick={() => setError(null)}
            style={{
                position: 'fixed',
                top: 0, left: 0, right: 0, bottom: 0,
                zIndex: 9999,
                backgroundColor: (isDragging || isLoading || success) ? 'rgba(0,0,0,0.6)' : 'rgba(0,0,0,0.4)',
                backdropFilter: 'blur(8px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
                opacity: (isDragging || isLoading || success || error) ? 1 : 0,
                pointerEvents: 'auto'
            }}
        >
            <div style={{
                width: 400,
                padding: '48px 32px',
                borderRadius: 24,
                background: 'rgba(20, 20, 25, 0.85)',
                border: `1px solid ${success ? 'rgba(16, 185, 129, 0.4)' : error ? 'rgba(239, 68, 68, 0.4)' : isDragging ? '#3b82f6' : 'rgba(255,255,255,0.08)'}`,
                boxShadow: isDragging ? '0 0 40px rgba(59, 130, 246, 0.15)' : '0 20px 40px rgba(0,0,0,0.4)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                transform: (isDragging || isLoading || success || error) ? 'scale(1)' : 'scale(0.95)',
                transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
            }}>
                {isLoading ? (
                    <>
                        <div style={{ position: 'relative' }}>
                            <div style={{
                                position: 'absolute', inset: -8, borderRadius: '50%',
                                borderWidth: 2, borderStyle: 'solid', borderColor: 'rgba(59, 130, 246, 0.1)',
                                borderTopColor: '#3b82f6',
                                animation: 'spin 1s linear infinite'
                            }} />
                            <Loader2 size={48} color="#3b82f6" />
                        </div>
                        <h3 style={{ marginTop: 24, fontSize: 16, fontWeight: 500, color: 'white' }}>Processing File...</h3>
                        <p style={{ marginTop: 8, fontSize: 13, color: '#888' }}>Parsing layers and geometry</p>
                    </>
                ) : success ? (
                    <>
                        <div style={{
                            width: 64, height: 64, borderRadius: '50%',
                            background: 'rgba(16, 185, 129, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                            marginBottom: 20
                        }}>
                            <Upload size={32} color="#10b981" />
                        </div>
                        <h3 style={{ fontSize: 16, fontWeight: 500, color: 'white' }}>Import Successful</h3>
                        <p style={{ marginTop: 8, fontSize: 13, color: '#888' }}>Your CAD file has been loaded.</p>
                    </>
                ) : error ? (
                    <>
                        <div style={{
                            width: 64, height: 64, borderRadius: '50%',
                            background: 'rgba(239, 68, 68, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                            marginBottom: 20
                        }}>
                            <FileWarning size={32} color="#ef4444" />
                        </div>
                        <h3 style={{ fontSize: 16, fontWeight: 500, color: '#ef4444' }}>Import Failed</h3>
                        <p style={{ marginTop: 8, fontSize: 13, color: '#bbb' }}>{error}</p>
                        <button
                            onClick={(e) => { e.stopPropagation(); setError(null); setIsDragging(false); }}
                            style={{
                                marginTop: 24,
                                padding: '8px 24px',
                                background: 'rgba(255,255,255,0.05)',
                                border: '1px solid rgba(255,255,255,0.1)',
                                color: 'white',
                                borderRadius: 8,
                                fontSize: 13,
                                cursor: 'pointer',
                                transition: 'all 0.2s'
                            }}
                            onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.1)'}
                            onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.05)'}
                        >
                            Close
                        </button>
                    </>
                ) : (
                    <>
                        <div style={{
                            width: 80, height: 80, borderRadius: '50%',
                            background: isDragging ? 'rgba(59, 130, 246, 0.15)' : 'rgba(255,255,255,0.03)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            marginBottom: 24,
                            border: `1px solid ${isDragging ? '#3b82f6' : 'rgba(255,255,255,0.1)'}`,
                            transition: 'all 0.3s ease'
                        }}>
                            <Upload size={36} color={isDragging ? '#3b82f6' : '#888'} />
                        </div>
                        <h3 style={{ fontSize: 18, fontWeight: 600, color: 'white', marginBottom: 8 }}>Drop File to Import</h3>
                        <p style={{ fontSize: 14, color: '#888', lineHeight: 1.5 }}>
                            Support for <span style={{ color: '#ccc' }}>DXF, DWG, OBJ, GLTF, GLB</span>
                        </p>
                    </>
                )}
            </div>

            <style>{`
                @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
            `}</style>
        </div>
    );
}

// Ensure no dashed borders or ugly defaults remain. Using pure CSS in JS with glassmorphism.
