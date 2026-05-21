import { Plus, Minus, Maximize, Minimize } from 'lucide-react';
import { useMap } from 'react-map-gl/mapbox';
import { useState } from 'react';

export function MapControls() {
    const { current: map } = useMap();
    const [isFullscreen, setIsFullscreen] = useState(false);

    const handleZoomIn = () => map?.zoomIn();
    const handleZoomOut = () => map?.zoomOut();

    const toggleFullscreen = () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen();
            setIsFullscreen(true);
        } else {
            if (document.exitFullscreen) {
                document.exitFullscreen();
                setIsFullscreen(false);
            }
        }
    };

    const buttonStyle = {
        width: 36,
        height: 36,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(26, 26, 26, 0.7)',
        backdropFilter: 'blur(12px)',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        borderRadius: 8,
        color: '#fff',
        cursor: 'pointer',
        transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
        boxShadow: '0 4px 12px rgba(0, 0, 0, 0.3)',
    };

    return (
        <div style={{
            position: 'absolute',
            bottom: 48,
            right: 20,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            zIndex: 10
        }}>
            <button
                onClick={toggleFullscreen}
                style={buttonStyle}
                onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'rgba(59, 130, 246, 0.2)';
                    e.currentTarget.style.borderColor = 'rgba(59, 130, 246, 0.4)';
                }}
                onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'rgba(26, 26, 26, 0.7)';
                    e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.1)';
                }}
            >
                {isFullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
            </button>

            <div style={{
                display: 'flex',
                flexDirection: 'column',
                background: 'rgba(26, 26, 26, 0.7)',
                backdropFilter: 'blur(12px)',
                borderRadius: 8,
                border: '1px solid rgba(255, 255, 255, 0.1)',
                overflow: 'hidden',
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.3)',
            }}>
                <button
                    onClick={handleZoomIn}
                    style={{ ...buttonStyle, border: 'none', background: 'transparent', boxShadow: 'none' }}
                    onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)'}
                    onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                >
                    <Plus size={18} />
                </button>
                <div style={{ height: 1, background: 'rgba(255, 255, 255, 0.05)', margin: '0 8px' }} />
                <button
                    onClick={handleZoomOut}
                    style={{ ...buttonStyle, border: 'none', background: 'transparent', boxShadow: 'none' }}
                    onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)'}
                    onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                >
                    <Minus size={18} />
                </button>
            </div>
        </div>
    );
}
