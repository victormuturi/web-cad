
import { useRef, useEffect } from 'react';

interface MassingPreviewCardProps {
    option: {
        id: string;
        name: string;
        description: string;
        scores?: { solar: number, wind: number, noise: number, access: number }; // Optional
        color?: string;
        ai_reasoning?: string[];
        strategy?: any; // VolumetricStrategy
    };
    isSelected: boolean;
    onClick: () => void;
}


export function MassingPreviewCard({ option, isSelected, onClick }: MassingPreviewCardProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    // Simple isometric render effect
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Clear
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // Constants
        const w = canvas.width;
        const h = canvas.height;
        const cx = w / 2;
        const cy = h / 2 + 20;
        const isoScale = 0.6;

        // Draw generic topology based on name
        ctx.fillStyle = isSelected ? 'rgba(59, 130, 246, 0.4)' : 'rgba(255,255,255,0.1)';
        ctx.strokeStyle = 'transparent';
        ctx.lineWidth = 0;

        const drawBlock = (x: number, y: number, z: number, width: number, depth: number, height: number, color: string) => {
            // Iso Projection: 
            // x_screen = (x - y) * cos(30)
            // y_screen = (x + y) * sin(30) - z
            const cos30 = 0.866;
            const sin30 = 0.5;

            const project = (px: number, py: number, pz: number) => ({
                x: cx + (px - py) * cos30 * isoScale,
                y: cy + ((px + py) * sin30 - pz) * isoScale
            });

            // Vertices
            const p0 = project(x, y, z);
            const p1 = project(x + width, y, z);
            const p2 = project(x + width, y + depth, z);
            const p3 = project(x, y + depth, z);
            const p4 = project(x, y, z + height);
            const p5 = project(x + width, y, z + height);
            const p6 = project(x + width, y + depth, z + height);
            const p7 = project(x, y + depth, z + height);

            ctx.fillStyle = color;
            ctx.strokeStyle = 'rgba(255,255,255,0.4)';
            ctx.lineJoin = 'round';

            // Top Face
            ctx.beginPath();
            ctx.moveTo(p4.x, p4.y);
            ctx.lineTo(p5.x, p5.y);
            ctx.lineTo(p6.x, p6.y);
            ctx.lineTo(p7.x, p7.y);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // Right Face
            ctx.beginPath();
            ctx.moveTo(p5.x, p5.y);
            ctx.lineTo(p6.x, p6.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.closePath();
            ctx.fillStyle = adjustColor(color, -20);
            ctx.fill();
            ctx.stroke();

            // Left Face
            ctx.beginPath();
            ctx.moveTo(p4.x, p4.y);
            ctx.lineTo(p7.x, p7.y);
            ctx.lineTo(p3.x, p3.y);
            ctx.lineTo(p0.x, p0.y);
            ctx.closePath();
            ctx.fillStyle = adjustColor(color, -40);
            ctx.fill();
            ctx.stroke();
        };

        const adjustColor = (color: string, _amount: number) => {
            return color;
        };

        // Render based on Topology Name
        if (option.name.toLowerCase().includes('courtyard')) {
            drawBlock(-40, -40, 0, 80, 20, 30, '#ddd'); // N
            drawBlock(-40, -40, 0, 20, 80, 30, '#ddd'); // W
            drawBlock(-40, 20, 0, 80, 20, 30, '#ddd');  // S
            drawBlock(20, -40, 0, 20, 80, 30, '#ddd');  // E
        } else if (option.name.toLowerCase().includes('stacked')) {
            drawBlock(-30, -30, 0, 60, 60, 20, '#blue');
            drawBlock(-20, -20, 20, 40, 40, 20, '#ddd');
            drawBlock(-10, -10, 40, 20, 20, 40, '#ddd');
        } else {
            // Wings / Default
            drawBlock(-40, -10, 0, 80, 20, 60, '#ddd');
            drawBlock(0, -30, 0, 20, 60, 30, '#ddd');
        }

    }, [option, isSelected]);

    return (
        <div
            onClick={onClick}
            style={{
                background: isSelected ? 'rgba(59, 130, 246, 0.2)' : 'rgba(255,255,255,0.03)',
                border: 'none',
                borderRadius: 12,
                padding: 12,
                cursor: 'pointer',
                transition: 'all 0.2s',
                display: 'flex',
                gap: 12,
                opacity: isSelected ? 1 : 0.7
            }}
        >
            {/* Isometric Canvas */}
            <div style={{ width: 100, height: 100, background: 'rgba(0,0,0,0.2)', borderRadius: 8, flexShrink: 0 }}>
                <canvas ref={canvasRef} width={100} height={100} />
            </div>

            {/* Content */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                <div style={{ fontWeight: 700, fontSize: 13, color: isSelected ? '#fff' : '#ddd', marginBottom: 4 }}>
                    {option.name}
                </div>
                <div style={{ fontSize: 11, color: '#888', lineHeight: 1.4, marginBottom: 8, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                    {option.description}
                </div>

                {/* AI Reasoning / Constraints */}
                {option.strategy?.constraints && (
                    <div style={{
                        fontSize: 10,
                        color: '#60a5fa',
                        background: 'rgba(59, 130, 246, 0.1)',
                        border: '1px solid rgba(59, 130, 246, 0.2)',
                        borderRadius: 4,
                        padding: '4px 6px',
                        marginBottom: 8,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 2
                    }}>
                        <div style={{ fontWeight: 700, marginBottom: 2 }}>INTENT:</div>
                        <div style={{ opacity: 0.9 }}>🌞 {option.strategy.constraints.solar_priority}</div>
                        <div style={{ opacity: 0.9 }}>🌬️ {option.strategy.constraints.ventilation}</div>
                    </div>
                )}


                {/* AI Scores (Derived from Weights) */}
                {option.strategy?.weights && (
                    <div style={{ display: 'flex', gap: 8, fontSize: 10, color: '#aaa', marginTop: 4 }}>
                        <span title="Orientation" style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                            🧭 <span style={{ color: '#fff' }}>{Math.round((option.strategy.weights.orientation_weight || 0) * 100)}%</span>
                        </span>
                        <span title="Green Ratio" style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                            🌿 <span style={{ color: '#fff' }}>{Math.round((option.strategy.weights.green_ratio_target || 0) * 100)}%</span>
                        </span>
                    </div>
                )}
            </div>
        </div>
    );
}


