import { create } from 'zustand';

export type PackageStatus = 'installed' | 'available' | 'beta';
export type AnalysisScale = 'building' | 'neighborhood' | 'city' | 'global';

export interface MarketplacePackage {
    id: string;
    name: string;
    author: string;
    description: string;
    version: string;
    tags: string[];             // stimulus_layer IDs this package applies to
    status: PackageStatus;
    endpoint?: string;          // backend endpoint if installed
    lang?: string;              // original language
    citations?: number;
    keywords?: string[];        // LLM matching keywords (auto-populated from manifest)
    scale?: AnalysisScale;
}

// ── Static seed list ───────────────────────────────────────────────────────────
const SEED_PACKAGES: MarketplacePackage[] = [
    {
        id: 'street_facade_analysis',
        name: 'Color Capital Analysis',
        author: 'WebCAD Urban Lab / Mask2Former',
        description: 'Maps window transparency, dominant colors, and signage density along 5-minute walksheds from POIs in Boston. Fully automated semantic segmentation and census tract correlation.',
        version: '2.0.0',
        tags: ['street', 'facade', 'segmentation'],
        status: 'installed',
        endpoint: '/analysis/modules/street_facade_analysis/run',
        lang: 'Python / Torch',
        keywords: ['color', 'colour', 'facade', 'window', 'transparency', 'signage', 'chromatic', 'visual'],
        scale: 'city',
    },
];

export const TAG_TO_LAYER: Record<string, string> = {
    'MOBILITY': 'mobility',
    'HOUSING': 'demographics',
    'PUBLIC SPACE': 'urban_features',
    'ECONOMY': 'stakeholders',
    'ECOLOGY': 'environmental',
    'DEMOGRAPHICS': 'demographics',
    'SUSTAINABILITY': 'sustainability',
    'CULTURE': 'culture',
};

interface ModuleRegistryState {
    packages: MarketplacePackage[];
    isSyncing: boolean;
    syncModulesFromServer: () => Promise<void>;
}

export const useModuleRegistryStore = create<ModuleRegistryState>((set, get) => ({
    packages: [...SEED_PACKAGES],
    isSyncing: false,
    
    syncModulesFromServer: async () => {
        set({ isSyncing: true });
        try {
            const res = await fetch('/analysis/modules/registry');
            if (!res.ok) {
                set({ isSyncing: false });
                return;
            }
            const data = await res.json();
            const serverModules: MarketplacePackage[] = (data.modules ?? []).map((m: any) => ({
                id: m.id,
                name: m.name,
                author: m.author ?? 'WebCAD',
                description: m.description ?? '',
                version: m.version ?? '1.0.0',
                tags: m.tags ?? [],
                status: (m.status as PackageStatus) ?? 'installed',
                endpoint: m.endpoint,
                keywords: m.keywords ?? [],
            }));

            // Merge: server overrides seed by ID
            const merged = new Map<string, MarketplacePackage>();
            SEED_PACKAGES.forEach(p => merged.set(p.id, p));
            serverModules.forEach(p => merged.set(p.id, p));
            
            set({ packages: Array.from(merged.values()), isSyncing: false });
            console.log(`[ModuleRegistryStore] Synced ${merged.size} modules from server.`);
        } catch (e) {
            console.warn('[ModuleRegistryStore] Server sync failed — using seed packages only.', e);
            set({ isSyncing: false });
        }
    }
}));
