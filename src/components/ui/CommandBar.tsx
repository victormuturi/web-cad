
import React, { useEffect, useRef, useState } from 'react';
import { useUIStore } from '../../store/uiStore';
import { useModeStore } from '../../store/modeStore';
import { Terminal } from 'lucide-react';
import { DraggablePanel } from './DraggablePanel';

const AVAILABLE_COMMANDS = [
    'wall', 'slab', 'select', 'dimension', 'clear', 'zoom', 'pan', 'rotate', 'help', 'layers', 'properties', 'views', 'tools', 'silhouette'
];

export function CommandBar() {
    const { commandHistory, logCommand, currentCommandInput, setCommandInput } = useUIStore();
    const { setMode, setTool } = useModeStore();
    const inputRef = useRef<HTMLInputElement>(null);
    const scrollRef = useRef<HTMLDivElement>(null);
    const [suggestions, setSuggestions] = useState<string[]>([]);
    const [selectedIndex, setSelectedIndex] = useState(0);

    // Auto-scroll to bottom of history
    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [commandHistory]);

    // Focus on mount
    useEffect(() => {
        inputRef.current?.focus();
    }, []);

    // Filter suggestions
    useEffect(() => {
        if (!currentCommandInput.trim()) {
            setSuggestions([]);
            return;
        }
        const lower = currentCommandInput.toLowerCase();
        const matches = AVAILABLE_COMMANDS.filter(cmd => cmd.startsWith(lower));
        setSuggestions(matches);
        setSelectedIndex(0);
    }, [currentCommandInput]);

    const executeCommand = (cmd: string) => {
        const cleanCmd = cmd.trim().toLowerCase();
        logCommand(`> ${cleanCmd}`);
        setCommandInput(''); // Clear input

        if (cleanCmd === 'wall') {
            setMode('DRAW');
            setTool('WALL');
            logCommand('Command: Wall (Start point...)');
        } else if (cleanCmd === 'slab') {
            setMode('DRAW');
            setTool('SLAB');
            logCommand('Command: Slab (Draw boundary...)');
        } else if (cleanCmd === 'select' || cleanCmd === 'sel') {
            setMode('SELECT');
            logCommand('Command: Select');
        } else if (cleanCmd === 'dim' || cleanCmd === 'dimension') {
            setMode('DRAW');
            setTool('DIM');
            logCommand('Command: Dimension (Start point...)');
        } else if (cleanCmd === 'dim' || cleanCmd === 'dimension') {
            setMode('DRAW');
            setTool('DIM');
            logCommand('Command: Dimension (Start point...)');

        } else if (cleanCmd === 'help') {
            logCommand('Available commands: wall, slab, select, dimension, silhouette, clear, zoom, pan, rotate');
        } else if (cleanCmd === 'clear') {
            // logCommand('Cleared');
        } else {
            logCommand('Unknown command');
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            if (suggestions.length > 0 && selectedIndex >= 0) {
                // Execute selected suggestion
                executeCommand(suggestions[selectedIndex]);
            } else {
                executeCommand(currentCommandInput);
            }
        } else if (e.key === 'Tab') {
            e.preventDefault();
            if (suggestions.length > 0) {
                setCommandInput(suggestions[selectedIndex]);
            }
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setSelectedIndex(prev => Math.max(0, prev - 1));
        } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            setSelectedIndex(prev => Math.min(suggestions.length - 1, prev + 1));
        }
    };

    const scrollContainerRef = useRef<HTMLDivElement>(null);

    const handleWheel = (e: React.WheelEvent) => {
        if (scrollContainerRef.current) {
            scrollContainerRef.current.scrollLeft += e.deltaY;
        }
    };

    return (
        <DraggablePanel
            panelId="command_bar"
            title="Command Line (Updated)"
            minHeight={32}
            headerless={true}
            overflowVisible={true}
        >
            <div style={{ position: 'relative', height: '100%', display: 'flex', alignItems: 'flex-end' }}>
                {/* floating Suggestions/Command List */}
                <div
                    ref={scrollContainerRef}
                    onWheel={handleWheel}
                    style={{
                        position: 'absolute',
                        bottom: '100%',
                        left: 0,
                        right: 40,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '8px 0',
                        overflowX: 'auto',
                        scrollbarWidth: 'none',
                        msOverflowStyle: 'none',
                        pointerEvents: 'auto'
                    }}
                >
                    {(suggestions.length > 0 ? suggestions : AVAILABLE_COMMANDS).map((cmd, i) => (
                        <div
                            key={cmd}
                            onClick={(e) => {
                                e.stopPropagation();
                                executeCommand(cmd);
                                inputRef.current?.focus();
                            }}
                            style={{
                                padding: '4px 12px',
                                borderRadius: 6,
                                background: (suggestions.length > 0 && i === selectedIndex)
                                    ? 'rgba(59, 130, 246, 0.5)'
                                    : 'rgba(255, 255, 255, 0.03)',
                                backdropFilter: 'blur(12px)',
                                color: (suggestions.length > 0 && i === selectedIndex) ? 'white' : '#aaa',
                                fontSize: '0.75rem',
                                fontFamily: 'monospace',
                                cursor: 'pointer',
                                whiteSpace: 'nowrap',
                                transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                                border: (suggestions.length > 0 && i === selectedIndex)
                                    ? '1px solid rgba(59, 130, 246, 0.6)'
                                    : '1px solid rgba(255, 255, 255, 0.08)',
                                boxShadow: (suggestions.length > 0 && i === selectedIndex)
                                    ? '0 0 15px rgba(59, 130, 246, 0.3)'
                                    : 'none',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 4
                            }}
                            onMouseEnter={() => suggestions.length > 0 && setSelectedIndex(i)}
                        >
                            {cmd}
                        </div>
                    ))}
                </div>

                {/* Main Input Bar */}
                <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    width: '100%',
                    height: 32,
                    padding: '0 12px',
                    gap: 12,
                    background: 'rgba(15, 15, 15, 0.9)',
                    borderRadius: 4,
                    border: '1px solid rgba(255,255,255,0.1)',
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', flex: 1 }}>
                        <Terminal size={12} color="#3b82f6" style={{ marginRight: 8 }} />
                        <input
                            id="command-input"
                            ref={inputRef}
                            style={{
                                background: 'transparent',
                                border: 'none',
                                color: 'white',
                                fontFamily: 'monospace',
                                width: '100%',
                                outline: 'none',
                                fontSize: '0.85rem'
                            }}
                            value={currentCommandInput}
                            onChange={(e) => setCommandInput(e.target.value)}
                            onKeyDown={handleKeyDown}
                            placeholder="Type a command..."
                            autoComplete="off"
                        />
                    </div>

                    <div
                        onClick={() => useUIStore.getState().togglePanel('command_bar')}
                        style={{
                            width: 20,
                            height: 20,
                            borderRadius: '50%',
                            background: 'rgba(255, 255, 255, 0.1)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            flexShrink: 0
                        }}
                    >
                        <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="18" y1="6" x2="6" y2="18"></line>
                            <line x1="6" y1="6" x2="18" y2="18"></line>
                        </svg>
                    </div>
                </div>
            </div>
            <style>{`
                ::-webkit-scrollbar {
                    display: none;
                }
            `}</style>
        </DraggablePanel>
    );
}
