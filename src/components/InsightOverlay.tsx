
import { useMemo } from 'react';
import { useCadStore } from '../store/store';
import { InsightEmitter } from '../ai/stubs/InsightEmitter';
import type { Insight } from '../ai/stubs/InsightEmitter';

export function InsightOverlay() {
    const { walls } = useCadStore();
    const wallList = walls();

    // Re-run analysis when walls change
    // Using simple iteration for prototype checks (efficient for <1000 items)
    const insights: Insight[] = useMemo(() => {
        return wallList.flatMap(w => InsightEmitter.analyzeWall(w));
    }, [wallList]);

    if (insights.length === 0) return null;

    return (
        <div style={{
            position: 'absolute',
            top: 60, // Below header
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 100,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            alignItems: 'center',
            pointerEvents: 'none' // Don't block clicks underneath
        }}>
            {insights.map(i => (
                <div key={i.id} style={{
                    background: i.type === 'warning' ? 'rgba(230, 126, 34, 0.9)' : 'rgba(52, 152, 219, 0.9)',
                    padding: '8px 16px',
                    borderRadius: 20,
                    color: 'white',
                    fontSize: 12,
                    fontWeight: 500,
                    boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
                    backdropFilter: 'blur(8px)',
                    maxWidth: 400,
                    textAlign: 'center',
                    pointerEvents: 'auto', // Allow dismissing later
                    border: '1px solid rgba(255,255,255,0.1)'
                }}>
                    <span style={{ marginRight: 6, fontWeight: 'bold' }}>
                        {i.type === 'warning' ? '⚠️' : 'ℹ️'}
                    </span>
                    {i.message}
                </div>
            ))}
        </div>
    );
}
