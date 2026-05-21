/**
 * src/store/slices/persistenceSlice.ts
 * WebCAD — Sites, Bookmarks, Folders & Search Persistence State
 * Extracted from analysisStore.ts (Phase 5 store decomposition)
 */
import type { Site, SearchRecord, Bookmark, Folder } from '../../analysisStore';

export interface PersistenceSlice {
    // Sites
    sites: Site[];
    selectedSiteId: string | null;
    isFetchingPersistence: boolean;
    fetchSites: () => Promise<void>;
    saveSite: (site: Site) => Promise<void>;
    addSite: (site: Site) => void;
    removeSite: (id: string) => void;
    deleteSite: (id: string) => Promise<void>;
    renameSite: (id: string, name: string) => void;
    setSelectedSiteId: (id: string | null) => void;
    updateSitePoints: (id: string, points: { lat: number; lng: number }[]) => void;
    focusSelectedSite: () => void;

    // Search history
    searches: SearchRecord[];
    fetchSearches: () => Promise<void>;
    logSearch: (query: string, lat: number, lng: number) => Promise<void>;
    locationSearchQuery: string;
    setLocationSearchQuery: (query: string) => void;
    projectSearchQuery: string;
    setProjectSearchQuery: (query: string) => void;
    projectSearches: string[];
    logProjectSearch: (query: string) => void;
    clearAllSearches: () => void;

    // Bookmarks & Folders
    bookmarks: Bookmark[];
    folders: Folder[];
    activeFolderId: number | null;
    setActiveFolderId: (id: number | null) => void;
    fetchBookmarks: () => Promise<void>;
    fetchFolders: () => Promise<void>;
    addBookmark: (bookmark: Omit<Bookmark, 'id' | 'timestamp'>) => Promise<void>;
    addFolder: (name: string, phase?: number, tool_ids?: string[]) => Promise<Folder | undefined>;
    removeBookmark: (id: number) => Promise<void>;
    removeFolder: (id: number) => Promise<void>;
    loadProject: (projectId: number) => Promise<void>;
}

export const persistenceDefaults: Omit<PersistenceSlice,
    'fetchSites' | 'saveSite' | 'addSite' | 'removeSite' | 'deleteSite' |
    'renameSite' | 'setSelectedSiteId' | 'updateSitePoints' | 'focusSelectedSite' |
    'fetchSearches' | 'logSearch' | 'setLocationSearchQuery' | 'setProjectSearchQuery' |
    'logProjectSearch' | 'clearAllSearches' |
    'fetchBookmarks' | 'fetchFolders' | 'addBookmark' | 'addFolder' |
    'removeBookmark' | 'removeFolder' | 'loadProject' | 'setActiveFolderId'
> = {
    sites: [],
    selectedSiteId: null,
    isFetchingPersistence: false,
    searches: [],
    locationSearchQuery: '',
    projectSearchQuery: '',
    projectSearches: [],
    bookmarks: [],
    folders: [],
    activeFolderId: null,
};
