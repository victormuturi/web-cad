
import { create } from 'zustand';

export type UnitType = 'm' | 'cm' | 'mm' | 'ft' | 'in';

interface SettingsState {
    // Units
    systemUnit: UnitType; // Internal unit (always 'm' for now)
    displayUnit: UnitType; // UI display unit
    precision: number; // Decimal places

    // Grid
    // Grid
    gridSize: number; // In display units
    gridEnabled: boolean;
    snapEnabled: boolean;
    orthoEnabled: boolean;

    // Actions
    setDisplayUnit: (unit: UnitType) => void;
    setPrecision: (p: number) => void;
    toggleGrid: () => void;
    toggleSnap: () => void;
    toggleOrtho: () => void;

    // Helpers
    toDisplay: (value: number) => string;
    fromDisplay: (value: number) => number;
}

const CONVERSION_FACTORS: Record<UnitType, number> = {
    m: 1,
    cm: 100,
    mm: 1000,
    ft: 3.28084,
    in: 39.3701
};

export const useSettingsStore = create<SettingsState>((set, get) => ({
    systemUnit: 'm',
    displayUnit: 'm',
    precision: 2,
    gridSize: 1.0,
    gridEnabled: false,
    snapEnabled: true,
    orthoEnabled: false,

    setDisplayUnit: (unit) => set({ displayUnit: unit }),
    setPrecision: (p) => set({ precision: p }),
    toggleGrid: () => set((state) => ({ gridEnabled: !state.gridEnabled })),
    toggleSnap: () => set((state) => ({ snapEnabled: !state.snapEnabled })),
    toggleOrtho: () => set((state) => ({ orthoEnabled: !state.orthoEnabled })),

    toDisplay: (value) => {
        const { displayUnit, precision } = get();
        const factor = CONVERSION_FACTORS[displayUnit];
        return (value * factor).toFixed(precision) + displayUnit;
    },

    fromDisplay: (value) => {
        const { displayUnit } = get();
        const factor = CONVERSION_FACTORS[displayUnit];
        return value / factor;
    }
}));
