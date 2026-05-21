import { create } from 'zustand';
import type { ProgramTemplate, Space, MassingOption } from '../utils/massingGenerator';


export type DrawMode = 'select' | 'square' | 'polyline' | 'slice' | 'circle' | 'triangle';

interface DesignStore {
    // Selection State
    availableTemplates: ProgramTemplate[];
    selectedTemplate: ProgramTemplate | null;
    activePrograms: Space[];

    // UI Tools State
    drawMode: DrawMode;
    customShapes: any[];
    selectedShapeIndex: number | null;
    hoveredCategory: string | null;

    // Massing / AI Options State
    massingOptions: MassingOption[];
    selectedOptionId: string | null;
    currentMassing: MassingOption | null;

    // Actions
    setAvailableTemplates: (templates: ProgramTemplate[]) => void;
    setSelectedTemplate: (template: ProgramTemplate | null) => void;
    setActivePrograms: (programs: Space[] | ((prev: Space[]) => Space[])) => void;

    setDrawMode: (mode: DrawMode) => void;
    setCustomShapes: (shapes: any[] | ((prev: any[]) => any[])) => void;
    setSelectedShapeIndex: (index: number | null) => void;
    setHoveredCategory: (category: string | null) => void;

    setMassingOptions: (options: MassingOption[]) => void;
    setSelectedOptionId: (id: string | null) => void;
    setCurrentMassing: (massing: MassingOption | null) => void;

    // Helper Actions
    removeProgram: (id: string) => void;
    updateProgramCount: (id: string, delta: number) => void;
    updateProgramParam: (id: string, param: 'area_m2' | 'floor_height', value: number) => void;
}

export const useDesignStore = create<DesignStore>((set) => ({
    availableTemplates: [],
    selectedTemplate: null,
    activePrograms: [],

    drawMode: 'select',
    customShapes: [],
    selectedShapeIndex: null,
    hoveredCategory: null,

    massingOptions: [],
    selectedOptionId: null,
    currentMassing: null,

    setAvailableTemplates: (templates) => set({ availableTemplates: templates }),
    setSelectedTemplate: (template) => set({ selectedTemplate: template }),
    setActivePrograms: (update) => set((state) => ({
        activePrograms: typeof update === 'function' ? update(state.activePrograms) : update
    })),

    setDrawMode: (mode) => set({ drawMode: mode }),
    setCustomShapes: (update) => set((state) => ({
        customShapes: typeof update === 'function' ? update(state.customShapes) : update
    })),
    setSelectedShapeIndex: (index) => set({ selectedShapeIndex: index }),
    setHoveredCategory: (category) => set({ hoveredCategory: category }),

    setMassingOptions: (options) => set({ massingOptions: options }),
    setSelectedOptionId: (id) => set({ selectedOptionId: id }),
    setCurrentMassing: (massing) => set({ currentMassing: massing }),

    removeProgram: (id) => set((state) => ({
        activePrograms: state.activePrograms.filter(p => p.id !== id)
    })),
    updateProgramCount: (id, delta) => set((state) => ({
        activePrograms: state.activePrograms.map(p => {
            if (p.id !== id) return p;
            return { ...p, count: Math.max(0, (p.count || 0) + delta) };
        })
    })),
    updateProgramParam: (id, param, value) => set((state) => ({
        activePrograms: state.activePrograms.map(p => {
            if (p.id !== id) return p;
            return { ...p, [param]: value };
        })
    }))
}));
