import { useEffect, useState } from 'react';
import { Marker } from 'react-map-gl/mapbox';
import { useAnalysisStore } from '../store/analysisStore';
import { Navigation } from 'lucide-react';

export function StreetViewNavigator() {
    const { animationState, setProgress, findNearestProgress } = useAnalysisStore();
    const { currentPath, progress } = animationState;

    const [position, setPosition] = useState<{ lat: number; lng: number } | null>(null);
    const [bearing, setBearing] = useState(0);

    // Sync position with progress
    useEffect(() => {
        if (!currentPath || currentPath.length < 2) {
            setPosition(null);
            return;
        }

        const idx = Math.min(
            currentPath.length - 1,
            Math.max(0, Math.floor(progress * (currentPath.length - 1)))
        );

        const point = currentPath[idx];
        setPosition(point);

        // Calculate bearing for the icon
        const nextIdx = Math.min(currentPath.length - 1, idx + 1);
        if (idx !== nextIdx) {
            const p1 = currentPath[idx];
            const p2 = currentPath[nextIdx];
            const angle = Math.atan2(p2.lng - p1.lng, p2.lat - p1.lat) * (180 / Math.PI);
            setBearing(angle);
        }
    }, [progress, currentPath]);

    if (!position || !currentPath || currentPath.length === 0) return null;

    return (
        <Marker
            longitude={position.lng}
            latitude={position.lat}
            draggable={true}
            onDrag={(e: any) => {
                const { lng, lat } = e.lngLat;
                const newProgress = findNearestProgress(lat, lng);
                setProgress(newProgress);
            }}
        >
            <div style={{
                width: '32px',
                height: '32px',
                background: 'rgba(59, 130, 246, 0.9)',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '2px solid white',
                boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
                cursor: 'grab',
                transform: `rotate(${bearing}deg)`,
                transition: 'transform 0.1s ease-out'
            }}>
                <Navigation size={18} color="white" fill="white" />
            </div>
        </Marker>
    );
}
