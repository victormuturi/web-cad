import { useState } from 'react';
import { useUIStore } from '../store/uiStore';
import type { ProgramTemplate, Space } from '../utils/massingGenerator';

export type Tab = 'analysis' | 'strategy' | 'design';

export type DrawMode = 'select' | 'square' | 'polyline' | 'slice' | 'circle' | 'triangle';

export function useDesignState() {
    const activeTab = useUIStore(s => s.activeBuildingDesignTab);
    const setActiveTab = useUIStore(s => s.setActiveBuildingDesignTab);
    const [availableTemplates, setAvailableTemplates] = useState<ProgramTemplate[]>([]);
    const [customShapes, setCustomShapes] = useState<any[]>([]); // Using any for CustomShape to avoid circ dep for now
    const [activePrograms, setActivePrograms] = useState<Space[]>([]);
    const [selectedTemplate, setSelectedTemplate] = useState<ProgramTemplate | null>(null);
    const [drawMode, setDrawMode] = useState<DrawMode>('select');

    // Additional UI state inferred from usage
    const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);
    const [selectedShapeIndex, setSelectedShapeIndex] = useState<number | null>(null);

    return {
        activeTab, setActiveTab,
        availableTemplates, setAvailableTemplates,
        customShapes, setCustomShapes,
        activePrograms, setActivePrograms,
        selectedTemplate, setSelectedTemplate,
        drawMode, setDrawMode,
        hoveredCategory, setHoveredCategory,
        selectedShapeIndex, setSelectedShapeIndex
    };
}
