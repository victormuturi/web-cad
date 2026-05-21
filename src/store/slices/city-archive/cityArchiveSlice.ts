/**
 * src/store/slices/cityArchiveSlice.ts
 * WebCAD — City-Wide Archive & POI Scanning State
 * Extracted from analysisStore.ts (Phase 5 store decomposition)
 */

export interface CityArchiveSlice {
    // City archive job
    cityArchiveJobId: string | null;
    cityArchiveStatus: {
        status: string;
        progress: number;
        total_tracts: number;
        completed_tracts: number;
        images_archived?: number;
        estimated_total_images?: number;
        current_geoid: string | null;
        city_boundary_geojson?: any;
    } | null;
    citySamplesPerTract: number;
    setCitySamplesPerTract: (n: number) => void;
    isSmartSampling: boolean;
    setSmartSampling: (active: boolean) => void;
    startCityArchive: (
        city: string,
        interval_m?: number,
        job_id?: string,
        samples_per_tract?: number,
        cache_only?: boolean,
        max_tracts?: number,
    ) => Promise<void>;
    pollCityArchiveStatus: () => Promise<void>;

    // Preview dots & corridors
    citySamplingDots: any | null;
    setCitySamplingDots: (dots: any | null) => void;
    commercialCorridorsGeoJSON: any | null;
    setCommercialCorridorsGeoJSON: (geojson: any | null) => void;

    // POI scanning
    poiScanJobId: string | null;
    cityPoiScanStatus: any | null;
    startPoiScan: (city: string) => Promise<void>;
    pollPoiScanStatus: () => Promise<void>;

    // Shared income / census overlay
    showIncomeMap: boolean;
    toggleIncomeMap: () => void;
    incomeData: any | null;
    fetchIncomeData: (lat: number, lng: number) => Promise<void>;
    selectedTract: { geoid: string; income: number; name?: string; commercial_count?: number } | null;
    setSelectedTract: (tract: CityArchiveSlice['selectedTract']) => void;
    lastFetchLocation: { lat: number; lng: number; timestamp: number } | null;
}

export const cityArchiveDefaults: Omit<CityArchiveSlice,
    'setCitySamplesPerTract' | 'setSmartSampling' | 'startCityArchive' | 'pollCityArchiveStatus' |
    'setCitySamplingDots' | 'setCommercialCorridorsGeoJSON' |
    'startPoiScan' | 'pollPoiScanStatus' |
    'toggleIncomeMap' | 'fetchIncomeData' | 'setSelectedTract'
> = {
    cityArchiveJobId: null,
    cityArchiveStatus: null,
    citySamplesPerTract: 10,
    isSmartSampling: true,
    citySamplingDots: null,
    commercialCorridorsGeoJSON: null,
    poiScanJobId: null,
    cityPoiScanStatus: null,
    showIncomeMap: false,
    incomeData: null,
    selectedTract: null,
    lastFetchLocation: null,
};
