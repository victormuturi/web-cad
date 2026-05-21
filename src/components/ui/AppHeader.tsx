import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Zap } from 'lucide-react';
import { useUIStore } from '../../store/uiStore';

interface AppHeaderProps {
    title?: string;
    version?: string;
}

/**
 * WebCAD — Project workspace floating header.
 * Minimal, transparent, floats above the map/3D canvas.
 * Matches the Urban Lab navigation aesthetic.
 */
export const AppHeader: React.FC<AppHeaderProps> = ({
    title = 'Workspace',
    version = 'v0.3'
}) => {
    const navigate = useNavigate();
    const { togglePanel, panels } = useUIStore();
    const isPinterestOpen = panels.pinterest?.open;

    return (
        <div style={{
            position: 'absolute',
            top: 0, left: 0, right: 0,
            height: 52,
            padding: '0 28px',
            zIndex: 1000,
            pointerEvents: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: 24,
        }}>
            {/* Back */}
            <button
                onClick={() => navigate('/')}
                style={{
                    background: 'none', border: 'none',
                    color: 'rgba(255,255,255,0.55)',
                    cursor: 'pointer', display: 'flex', alignItems: 'center',
                    padding: 0, transition: 'color 0.15s', pointerEvents: 'auto',
                    fontFamily: 'var(--font-sans)',
                }}
                onMouseEnter={e => (e.currentTarget.style.color = '#fff')}
                onMouseLeave={e => (e.currentTarget.style.color = 'rgba(255,255,255,0.55)')}
            >
                <ArrowLeft size={14} strokeWidth={1.5} />
            </button>

            {/* Brand wordmark */}
            <span style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 11, letterSpacing: '0.38em',
                color: 'rgba(255,255,255,0.45)',
                fontWeight: 400, pointerEvents: 'none',
            }}>
                WebCAD
            </span>

            {/* Project title */}
            {title && (
                <span style={{
                    fontSize: 11, color: 'rgba(255,255,255,0.35)',
                    fontFamily: 'var(--font-sans)', letterSpacing: '0.04em',
                    pointerEvents: 'none',
                }}>
                    / {title}
                </span>
            )}

            <div style={{ flex: 1 }} />

            {/* Right controls */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 18, pointerEvents: 'auto' }}>
                {/* Status */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <div style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--status-active)' }} />
                    <span style={{ fontSize: 10, color: 'var(--status-active)', fontFamily: 'var(--font-mono)', letterSpacing: '0.1em' }}>
                        ONLINE
                    </span>
                </div>

                {/* Inspiration toggle */}
                <button
                    onClick={() => togglePanel('pinterest')}
                    style={{
                        background: 'none', border: 'none',
                        color: isPinterestOpen ? '#fff' : 'rgba(255,255,255,0.45)',
                        cursor: 'pointer', display: 'flex', alignItems: 'center',
                        gap: 6, fontSize: 10, fontFamily: 'var(--font-sans)',
                        letterSpacing: '0.12em', padding: 0, transition: 'color 0.15s',
                    }}
                    onMouseEnter={e => (e.currentTarget.style.color = '#fff')}
                    onMouseLeave={e => (e.currentTarget.style.color = isPinterestOpen ? '#fff' : 'rgba(255,255,255,0.45)')}
                >
                    <Zap size={12} fill={isPinterestOpen ? 'currentColor' : 'none'} />
                    INSPO
                </button>
            </div>
        </div>
    );
};
