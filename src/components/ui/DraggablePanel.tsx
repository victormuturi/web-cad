import React from 'react';
import { motion, useDragControls, AnimatePresence } from 'framer-motion';
import { GripHorizontal, X, ArrowLeft } from 'lucide-react';
import { useUIStore } from '../../store/uiStore';
import type { PanelId } from '../../store/uiStore';

// Helper to check for magnetic snap
const SNAP_THRESHOLD = 15;

// Imports updated above or existing
// ...
interface DraggablePanelProps {
    panelId: PanelId;
    title: React.ReactNode;
    children: React.ReactNode;
    minWidth?: number;
    minHeight?: number;
    className?: string;
    headerless?: boolean;
    overflowVisible?: boolean;
    onClose?: () => void;
    borderRadius?: number;
    hideIcon?: boolean;
    headerStyle?: React.CSSProperties;
    circularCloseButton?: boolean;
    unified?: boolean;
    centered?: boolean;
    isDocked?: boolean;
    resizable?: boolean;
}

export function DraggablePanel({
    panelId,
    title,
    children,
    className,
    minWidth = 300,
    minHeight = 100,
    headerless = false,
    onClose,
    borderRadius: propBorderRadius,
    hideIcon: propHideIcon,
    headerStyle: propHeaderStyle,
    circularCloseButton: propCircularCloseButton,
    unified = false,
    centered = false,
    isDocked = false,
    overflowVisible = false,
    resizable = true,
}: DraggablePanelProps) {
    // Apply unified defaults if enabled
    const borderRadius = unified ? 32 : (propBorderRadius ?? 8);
    const hideIcon = unified ? true : (propHideIcon ?? false);
    const circularCloseButton = unified ? true : (propCircularCloseButton ?? false);

    const defaultUnifiedHeaderStyle: React.CSSProperties = {
        background: 'linear-gradient(to right, rgba(255,255,255,0.03), transparent)',
        borderBottom: 'none',
        padding: '20px 20px 0 0', // Top aligned right-heavy for close button
        justifyContent: 'flex-end',
        height: 'auto',
        minHeight: 32
    };

    const headerStyle = unified ? { ...defaultUnifiedHeaderStyle, ...propHeaderStyle } : propHeaderStyle;

    // BACK BUTTON LOGIC
    const handlePanelBack = useUIStore(s => s.handlePanelBack);
    // Rough check for "Top Left" - x < 300, y < 300.
    // Also check if it's eligible for back navigation (part of the flow)
    const canGoBack = ['location_info', 'draw', 'zoning'].includes(panelId) &&
        (useUIStore.getState().panels[panelId]?.x || 0) < 400 &&
        (useUIStore.getState().panels[panelId]?.y || 0) < 400;

    const controls = useDragControls();
    const [resizingEdge, setResizingEdge] = React.useState<'left' | 'right' | 'bottom' | 'top' | null>(null);
    const [initialState, setInitialState] = React.useState<{ x: number, y: number, width: number, height: number, mouseX: number, mouseY: number } | null>(null);
    const [localSize, setLocalSize] = React.useState<{ width: number, height: number, x: number, y: number } | null>(null);

    // Get state from store
    const panelState = useUIStore(s => s.panels[panelId]);
    const allPanels = useUIStore(s => s.panels);
    const updatePanel = useUIStore(s => s.updatePanel);
    const togglePanel = useUIStore(s => s.togglePanel);
    const bringToFront = useUIStore(s => s.bringToFront);

    // Handle Resize Start
    const handleResizeStart = (e: React.PointerEvent, edge: 'left' | 'right' | 'bottom' | 'top') => {
        e.stopPropagation();
        e.preventDefault();
        setResizingEdge(edge);
        setInitialState({
            x: panelState.x,
            y: panelState.y,
            width: panelState.width,
            height: panelState.height,
            mouseX: e.clientX,
            mouseY: e.clientY
        });
        setLocalSize({
            width: panelState.width,
            height: panelState.height,
            x: panelState.x,
            y: panelState.y
        });
        bringToFront(panelId);
    };

    // Resize effect
    React.useEffect(() => {
        if (!resizingEdge || !initialState) return;

        const handlePointerMove = (e: PointerEvent) => {
            const deltaX = e.clientX - initialState.mouseX;
            const deltaY = e.clientY - initialState.mouseY;
            const updates: { width: number, height: number, x: number, y: number } = {
                width: initialState.width,
                height: initialState.height,
                x: initialState.x,
                y: initialState.y
            };

            if (resizingEdge === 'right') {
                updates.width = Math.max(minWidth, initialState.width + deltaX);
            } else if (resizingEdge === 'left') {
                const newWidth = Math.max(minWidth, initialState.width - deltaX);
                const actualDeltaX = initialState.width - newWidth;
                updates.width = newWidth;
                updates.x = initialState.x + actualDeltaX;
            } else if (resizingEdge === 'bottom') {
                updates.height = Math.max(minHeight, initialState.height + deltaY);
            } else if (resizingEdge === 'top') {
                const calculatedHeight = initialState.height - deltaY;

                // Triggers "Collapse" behavior if dragging down aggressively past minHeight
                if (deltaY > 40 && calculatedHeight < minHeight) {
                    updates.height = 60; // Collapsed height (tabs only)
                    updates.y = initialState.y + (initialState.height - 60);
                } else {
                    const newHeight = Math.max(minHeight, calculatedHeight);
                    const actualDeltaY = initialState.height - newHeight;
                    updates.height = newHeight;
                    updates.y = initialState.x === undefined ? 0 : initialState.y + actualDeltaY;
                    // Note: initialState.y updated below
                    updates.y = initialState.y + actualDeltaY;
                }
            }

            setLocalSize(updates);
        };

        const handlePointerUp = (_e: PointerEvent) => {
            if (localSize) {
                updatePanel(panelId, localSize);
            }
            setResizingEdge(null);
            setInitialState(null);
            setLocalSize(null);
        };

        window.addEventListener('pointermove', handlePointerMove);
        window.addEventListener('pointerup', handlePointerUp);

        return () => {
            window.removeEventListener('pointermove', handlePointerMove);
            window.removeEventListener('pointerup', handlePointerUp);
        };
    }, [resizingEdge, initialState, localSize, panelId, updatePanel, minWidth, minHeight, bringToFront]);

    // If for some reason panel state is missing (shouldn't happen if initialized correctly)
    if (!panelState || !panelState.open) return null;

    // Drag End Handler to update store and snap
    const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: { point: { x: number; y: number }; offset: { x: number; y: number } }) => {
        // ... (snap logic remains same)
        const newX = panelState.x + info.offset.x;
        const newY = panelState.y + info.offset.y;

        let snappedX = newX;
        let snappedY = newY;

        Object.entries(allPanels).forEach(([otherId, otherState]) => {
            if (otherId === panelId || !otherState.open) return;

            if (Math.abs(newX - otherState.x) < SNAP_THRESHOLD) snappedX = otherState.x;
            if (Math.abs(newX - (otherState.x + otherState.width)) < SNAP_THRESHOLD) snappedX = otherState.x + otherState.width;
            if (Math.abs((newX + panelState.width) - otherState.x) < SNAP_THRESHOLD) snappedX = otherState.x - panelState.width;
            if (Math.abs((newX + panelState.width) - (otherState.x + otherState.width)) < SNAP_THRESHOLD) snappedX = otherState.x + otherState.width - panelState.width;

            if (Math.abs(newY - otherState.y) < SNAP_THRESHOLD) snappedY = otherState.y;
            if (Math.abs(newY - (otherState.y + otherState.height)) < SNAP_THRESHOLD) snappedY = otherState.y + otherState.height;
        });

        const TOP_BAR_HEIGHT = 0;
        const BOTTOM_BAR_HEIGHT = 32;

        if (Math.abs(snappedX) < SNAP_THRESHOLD) snappedX = 0;
        if (Math.abs(snappedY - TOP_BAR_HEIGHT) < SNAP_THRESHOLD) snappedY = TOP_BAR_HEIGHT;
        if (Math.abs(snappedX + panelState.width - window.innerWidth) < SNAP_THRESHOLD) snappedX = window.innerWidth - panelState.width;

        const maxY = window.innerHeight - BOTTOM_BAR_HEIGHT - panelState.height;
        snappedY = Math.max(TOP_BAR_HEIGHT, Math.min(maxY, snappedY));

        updatePanel(panelId, { x: snappedX, y: snappedY });
    };

    return (
        <motion.div
            drag={!resizingEdge && !isDocked} // Disable dragging while resizing or if docked
            dragControls={controls}
            dragListener={headerless && !isDocked ? true : false}
            dragMomentum={false}
            dragElastic={0}
            initial={false}
            animate={{
                x: localSize ? localSize.x : panelState.x,
                y: localSize ? localSize.y : panelState.y,
                width: localSize ? localSize.width : panelState.width,
                height: localSize ? localSize.height : panelState.height,
                zIndex: panelState.zIndex
            }}
            transition={{
                type: 'spring',
                stiffness: 1000,
                damping: 50,
                mass: 0.1,
                // Disable animation during resizing for snappiness
                ...(resizingEdge ? { duration: 0 } : {})
            }}
            onDragEnd={handleDragEnd}
            onPointerDown={() => bringToFront(panelId)}
            style={{
                position: 'absolute',
                background: 'rgba(15, 15, 15, 0.82)',
                backdropFilter: 'blur(20px) saturate(180%)',
                border: isDocked ? 'none' : '1px solid rgba(255, 255, 255, 0.08)',
                borderLeft: isDocked ? '1px solid rgba(255, 255, 255, 0.08)' : undefined,
                borderRadius: isDocked ? 0 : borderRadius,
                display: 'flex',
                flexDirection: 'column',
                boxShadow: isDocked ? 'none' : '0 20px 40px rgba(0,0,0,0.4), 0 0 0 1px rgba(255,255,255,0.05)',
                touchAction: 'none',
                userSelect: 'none',
                WebkitUserSelect: 'none',
                ...(className === 'info-row-transparent' && {
                    background: 'transparent',
                    backdropFilter: 'none',
                    border: 'none',
                    boxShadow: 'none'
                })
            }}
            className={className}
        >
            {/* Header - Conditional */}
            {!headerless && (
                <div
                    onPointerDown={(e) => controls.start(e)}
                    style={{
                        height: 32,
                        background: 'rgba(255,255,255,0.05)',
                        borderBottom: '1px solid rgba(255,255,255,0.1)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0 8px',
                        cursor: 'grab',
                        userSelect: 'none',
                        flexShrink: 0,
                        ...headerStyle
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {!hideIcon && <GripHorizontal size={14} color="#666" />}

                        {/* Back Button */}
                        {canGoBack && (
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handlePanelBack(panelId);
                                }}
                                style={{
                                    background: 'rgba(255,255,255,0.1)',
                                    border: 'none',
                                    borderRadius: 4,
                                    padding: 4,
                                    marginRight: 4,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center'
                                }}
                            >
                                <ArrowLeft size={12} color="#ccc" />
                            </button>
                        )}

                        {typeof title === 'string' ? (
                            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#ddd' }}>{title}</span>
                        ) : (
                            title
                        )}
                    </div>
                    <div
                        onClick={(e) => {
                            e.stopPropagation();
                            if (onClose) onClose();
                            else togglePanel(panelId);
                        }}
                        style={{
                            cursor: 'pointer',
                            padding: 2,
                            ...(circularCloseButton ? {
                                background: 'white',
                                borderRadius: '50%',
                                width: 16,
                                height: 16,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                            } : {})
                        }}
                    >
                        <X size={circularCloseButton ? 12 : 14} color={circularCloseButton ? "black" : "#aaa"} />
                    </div>
                </div>
            )}

            {/* Content */}
            <div style={{
                flex: 1,
                overflow: overflowVisible ? 'visible' : 'auto',
                display: 'flex',
                flexDirection: 'column',
                pointerEvents: 'auto',
                position: 'relative',
                scrollbarWidth: 'none', // Hide default scrollbar
                borderRadius: `0 0 ${borderRadius}px ${borderRadius}px`
            }}>
                <style>{`
                    div::-webkit-scrollbar {
                        width: 4px;
                    }
                    div::-webkit-scrollbar-thumb {
                        background: rgba(255, 255, 255, 0.1);
                        border-radius: 10px;
                    }
                    div::-webkit-scrollbar-track {
                        background: transparent;
                    }
                `}</style>
                {unified && centered ? (
                    <div style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        width: '100%',
                        height: '100%',
                        overflowX: 'hidden',
                        overflowY: 'auto',
                        padding: '0 20px 24px 20px',
                        boxSizing: 'border-box'
                    }}>
                        <div style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 16,
                            color: 'white',
                            width: '100%',
                            maxWidth: 280,
                        }}>
                            {children}
                        </div>
                    </div>
                ) : children}
            </div>

            {/* Resize Handles */}
            {!isDocked && resizable && (
                <>
                    <ResizeHandle
                        edge="right"
                        onPointerDown={(e) => handleResizeStart(e, 'right')}
                        isResizing={resizingEdge === 'right'}
                    />
                    <ResizeHandle
                        edge="left"
                        onPointerDown={(e) => handleResizeStart(e, 'left')}
                        isResizing={resizingEdge === 'left'}
                    />
                    <ResizeHandle
                        edge="bottom"
                        onPointerDown={(e) => handleResizeStart(e, 'bottom')}
                        isResizing={resizingEdge === 'bottom'}
                    />
                    <ResizeHandle
                        edge="top"
                        onPointerDown={(e) => handleResizeStart(e, 'top')}
                        isResizing={resizingEdge === 'top'}
                    />
                </>
            )}
        </motion.div>
    );
}

interface ResizeHandleProps {
    edge: 'right' | 'left' | 'bottom' | 'top';
    onPointerDown: (e: React.PointerEvent) => void;
    isResizing: boolean;
}

function ResizeHandle({ edge, onPointerDown, isResizing }: ResizeHandleProps) {
    const [isHover, setIsHover] = React.useState(false);

    const handleMouseEnter = () => setIsHover(true);
    const handleMouseLeave = () => setIsHover(false);

    const isHorizontal = edge === 'right' || edge === 'left';

    const handleStyle: React.CSSProperties = {
        position: 'absolute',
        zIndex: 100,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        ...(edge === 'right' && { top: 0, right: -4, bottom: 0, width: 10, cursor: 'ew-resize' }),
        ...(edge === 'left' && { top: 0, left: -4, bottom: 0, width: 10, cursor: 'ew-resize' }),
        ...(edge === 'bottom' && { bottom: -4, left: 0, right: 0, height: 10, cursor: 'ns-resize' }),
        ...(edge === 'top' && { top: -4, left: 0, right: 0, height: 10, cursor: 'ns-resize' }),
    };

    return (
        <div
            onPointerDown={onPointerDown}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            style={{
                ...handleStyle,
                background: 'transparent',
                transition: 'background 0.2s'
            }}
        >
            <AnimatePresence>
                {(isHover || isResizing) && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.5 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.5 }}
                        style={{
                            width: isHorizontal ? 4 : 24,
                            height: isHorizontal ? 24 : 4,
                            background: 'rgba(255, 255, 255, 0.4)',
                            borderRadius: 4,
                            boxShadow: '0 0 10px rgba(0,0,0,0.5)',
                            pointerEvents: 'none'
                        }}
                    />
                )}
            </AnimatePresence>
        </div>
    );
}
