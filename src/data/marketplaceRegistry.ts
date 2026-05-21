// ─── L.U.C.A. Model Marketplace Registry ─────────────────────────────────────
// Typed registry of analysis models available to the platform.
// Status: 'installed' | 'available' | 'not-built'
// 'available' = can be installed/simulated; 'not-built' = future roadmap

export type ModelStatus = 'installed' | 'available' | 'not-built';
export type ModelInputType = 'street-imagery' | 'geometry' | 'gis' | 'satellite' | 'doc' | 'gtfs';

export interface MarketplaceModel {
    id: string;
    name: string;
    tagline: string;
    description: string;
    category: string;          // maps to stimulus layer label
    clusterIds: string[];      // which clusters this populates
    inputType: ModelInputType[];
    outputMetric: string;      // e.g. "signage_density_score"
    status: ModelStatus;
    version?: string;
    author?: string;
}

export const MARKETPLACE_MODELS: MarketplaceModel[] = [
    {
        id: 'cv-signage',
        name: 'Signage Density Detector',
        tagline: 'Reads urban legibility from street imagery',
        description: 'Uses computer vision to detect and classify signage density along street frontages, scoring legibility and commercial activity intensity.',
        category: 'Urban Features',
        clusterIds: ['urban_features', 'culture'],
        inputType: ['street-imagery'],
        outputMetric: 'signage_density_score',
        status: 'available',
        version: '0.9.1',
        author: 'L.U.C.A. Core',
    },
    {
        id: 'ground-permeability',
        name: 'Ground-Floor Permeability',
        tagline: 'Measures active frontage ratio from geometry',
        description: 'Analyses uploaded building geometry to compute ground-floor openings vs. blank walls, scoring permeability and public-private interface quality.',
        category: 'Mobility',
        clusterIds: ['mobility', 'urban_features'],
        inputType: ['geometry'],
        outputMetric: 'ground_permeability_ratio',
        status: 'available',
        version: '1.0.0',
        author: 'L.U.C.A. Core',
    },
    {
        id: 'solar-shade',
        name: 'Solar Exposure Estimator',
        tagline: 'Simulates annual shading from site geometry',
        description: 'Runs sun-path simulation against the site boundary and surrounding massing to estimate seasonal solar exposure and shading comfort.',
        category: 'Environmental',
        clusterIds: ['environmental', 'sustainability'],
        inputType: ['geometry', 'gis'],
        outputMetric: 'solar_exposure_score',
        status: 'available',
        version: '0.8.2',
        author: 'L.U.C.A. Core',
    },
    {
        id: 'transit-acc',
        name: 'Transit Accessibility Index',
        tagline: 'Scores multimodal access from GTFS data',
        description: 'Computes a weighted accessibility score combining walking distance to stops, route frequency, and intermodal transfer quality.',
        category: 'Mobility',
        clusterIds: ['mobility'],
        inputType: ['gis', 'gtfs'],
        outputMetric: 'transit_accessibility_index',
        status: 'available',
        version: '1.1.0',
        author: 'L.U.C.A. Core',
    },
    {
        id: 'ped-flow',
        name: 'Pedestrian Flow Predictor',
        tagline: 'Forecasts movement patterns across the site',
        description: 'Uses network analysis and time-of-day GIS data to forecast pedestrian flow intensities across street segments within the analysis boundary.',
        category: 'Demographics',
        clusterIds: ['demographics', 'mobility'],
        inputType: ['gis'],
        outputMetric: 'pedestrian_flow_index',
        status: 'available',
        version: '0.7.0',
        author: 'L.U.C.A. Core',
    },
    {
        id: 'retail-pulse',
        name: 'Retail Activity Inference',
        tagline: 'Infers commercial vitality from imagery + POI',
        description: 'Cross-references street imagery with POI density and category mix to estimate retail vibrancy across time windows.',
        category: 'Culture',
        clusterIds: ['culture', 'stakeholders'],
        inputType: ['street-imagery', 'gis'],
        outputMetric: 'retail_vitality_score',
        status: 'available',
        version: '0.6.1',
        author: 'L.U.C.A. Core',
    },
    {
        id: 'heat-island',
        name: 'Heat Island Mapper',
        tagline: 'Identifies surface temperature hotspots',
        description: 'Processes satellite thermal imagery and surface material data to map urban heat island intensity at street-block resolution.',
        category: 'Environmental',
        clusterIds: ['environmental'],
        inputType: ['satellite', 'gis'],
        outputMetric: 'heat_island_intensity',
        status: 'not-built',
        version: 'roadmap',
        author: 'L.U.C.A. Research',
    },
    {
        id: 'facade-trans',
        name: 'Façade Transparency Score',
        tagline: 'Detects visual permeability of building fronts',
        description: 'Applies a segmentation model to street-level imagery to classify opaque, semi-transparent, and fully transparent façade zones along the streetwall.',
        category: 'Urban Features',
        clusterIds: ['urban_features'],
        inputType: ['street-imagery'],
        outputMetric: 'facade_transparency_score',
        status: 'not-built',
        version: 'roadmap',
        author: 'L.U.C.A. Research',
    },
];

/** Quick lookup: all models relevant to a given cluster ID */
export function getModelsForCluster(clusterId: string): MarketplaceModel[] {
    return MARKETPLACE_MODELS.filter(m => m.clusterIds.includes(clusterId));
}

/** All installed models */
export function getInstalledModels(): MarketplaceModel[] {
    return MARKETPLACE_MODELS.filter(m => m.status === 'installed');
}

/** Filter models by a list of layer/cluster IDs */
export function getPackagesForLayers(layers: string[]): MarketplaceModel[] {
    return MARKETPLACE_MODELS.filter(m => m.clusterIds.some(cid => layers.includes(cid)));
}
