/**
 * DATUM — projectStore.ts
 *
 * Manages project folders, bookmarks, search history, and project lifecycle.
 * Extracted from the monolithic analysisStore for focused re-render scoping.
 *
 * All consumers can migrate to: import { useProjectStore } from './projectStore'
 * Legacy: useAnalysisStore still re-exports all these fields for backward compat.
 */
import { create } from 'zustand';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface Folder {
    id: number;
    name: string;
    phase: number;
    tool_ids?: string[];
    workspace?: string;
    created_at: string;
}

export interface Bookmark {
    id: number;
    name: string;
    address: string;
    lat: number;
    lng: number;
    folder_id?: number | null;
    site_id?: string | null;
    preview_url?: string;
    timestamp: string;
}

// ─── Store Interface ──────────────────────────────────────────────────────────

interface ProjectStore {
    // Folders (projects)
    folders: Folder[];
    activeFolderId: number | null;
    setActiveFolderId: (id: number | null) => void;
    fetchFolders: () => Promise<void>;
    addFolder: (name: string, phase?: number, tool_ids?: string[], workspace?: string) => Promise<Folder | undefined>;
    removeFolder: (id: number) => Promise<void>;

    // Bookmarks (saved locations)
    bookmarks: Bookmark[];
    fetchBookmarks: (folderId?: number) => Promise<void>;
    addBookmark: (bookmark: Omit<Bookmark, 'id' | 'timestamp'>) => Promise<void>;
    removeBookmark: (id: number) => Promise<void>;

    // Project loading (combines bookmarks + sites in one atomic fetch)
    loadProject: (projectId: number) => Promise<void>;

    // Search history (project name search)
    projectSearchQuery: string;
    setProjectSearchQuery: (query: string) => void;
    projectSearches: string[];
    logProjectSearch: (query: string) => void;
    clearAllSearches: () => void;

    // Project title
    projectTitle: string;
    setProjectTitle: (title: string) => void;

    // Update folder
    updateFolder: (id: number, data: Partial<Omit<Folder, 'id' | 'created_at'>>) => Promise<void>;
}

// ─── Store ───────────────────────────────────────────────────────────────────

export const useProjectStore = create<ProjectStore>((set, get) => ({

    // ── Folders ────────────────────────────────────────────────────────────
    folders: [],
    activeFolderId: null,
    setActiveFolderId: (id) => set({ activeFolderId: id }),

    fetchFolders: async () => {
        try {
            const res = await fetch('/analysis/folders');
            if (res.ok) set({ folders: await res.json() });
        } catch (e) {
            console.error('[projectStore] fetchFolders:', e);
        }
    },

    addFolder: async (name, phase = 1, tool_ids = [], workspace = 'analyze') => {
        try {
            const res = await fetch('/analysis/folders', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, phase, tool_ids, workspace }),
            });
            if (res.ok) {
                const folder: Folder = await res.json();
                set(s => ({ folders: [...s.folders, folder] }));
                return folder;
            }
        } catch (e) {
            console.error('[projectStore] addFolder:', e);
        }
        return undefined;
    },

    removeFolder: async (id) => {
        try {
            const res = await fetch(`/analysis/folders/${id}`, { method: 'DELETE' });
            if (res.ok) {
                set(s => ({
                    folders: s.folders.filter(f => f.id !== id),
                    bookmarks: s.bookmarks.map(b =>
                        b.folder_id === id ? { ...b, folder_id: null } : b
                    ),
                }));
            }
        } catch (e) {
            console.error('[projectStore] removeFolder:', e);
        }
    },

    updateFolder: async (id, data) => {
        try {
            const res = await fetch(`/analysis/folders/${id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data),
            });
            if (res.ok) {
                const updated = await res.json();
                set(s => ({
                    folders: s.folders.map(f => f.id === id ? updated : f)
                }));
            }
        } catch (e) {
            console.error('[projectStore] updateFolder:', e);
        }
    },

    // ── Bookmarks ─────────────────────────────────────────────────────────
    bookmarks: [],

    fetchBookmarks: async (folderId) => {
        try {
            const url = folderId ? `/analysis/bookmarks?folder_id=${folderId}` : '/analysis/bookmarks';
            const res = await fetch(url);
            if (res.ok) set({ bookmarks: await res.json() });
        } catch (e) {
            console.error('[projectStore] fetchBookmarks:', e);
        }
    },

    addBookmark: async (bookmark) => {
        try {
            const res = await fetch('/analysis/bookmarks', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(bookmark),
            });
            if (res.ok) {
                const saved: Bookmark = await res.json();
                set(s => ({ bookmarks: [saved, ...s.bookmarks] }));
            }
        } catch (e) {
            console.error('[projectStore] addBookmark:', e);
        }
    },

    removeBookmark: async (id) => {
        try {
            const res = await fetch(`/analysis/bookmarks/${id}`, { method: 'DELETE' });
            if (res.ok) set(s => ({ bookmarks: s.bookmarks.filter(b => b.id !== id) }));
        } catch (e) {
            console.error('[projectStore] removeBookmark:', e);
        }
    },

    // ── Project Load ──────────────────────────────────────────────────────
    loadProject: async (projectId) => {
        try {
            if (get().folders.length === 0) await get().fetchFolders();

            const [bmRes, siteRes] = await Promise.all([
                fetch(`/analysis/bookmarks?folder_id=${projectId}`),
                fetch(`/analysis/sites?folder_id=${projectId}`),
            ]);

            let bookmarks: Bookmark[] = [];
            if (bmRes.ok) bookmarks = await bmRes.json();

            // Sites still live in analysisStore — dispatch an event for it to handle
            if (siteRes.ok) {
                const raw = await siteRes.json();
                const sites = raw.map((d: any) => ({
                    ...d,
                    ...(d.analysis_data || {}),
                    analysis_data: undefined,
                }));
                window.dispatchEvent(new CustomEvent('datum:project-sites-loaded', { detail: { sites, projectId } }));
            }

            set({ activeFolderId: projectId, bookmarks });

            // Restore map location from latest bookmark
            const { useCadStore } = await import('./store');
            if (bookmarks.length > 0) {
                const latest = bookmarks[0];
                useCadStore.getState().setMetadata({
                    location: { lat: latest.lat, lng: latest.lng, address: latest.address },
                });
                // Use datum:map-recenter (not site-location-change) so the map camera moves
                // without triggering the luca:navigate → submitHypothesis chain, which would
                // clobber a fresh user search with the stale saved-project location.
                window.dispatchEvent(new CustomEvent('datum:map-recenter', {
                    detail: { center: { lat: latest.lat, lng: latest.lng } },
                }));
            } else {
                useCadStore.getState().setMetadata({ location: null });
            }
        } catch (e) {
            console.error('[projectStore] loadProject:', e);
        }
    },

    // ── Search History ────────────────────────────────────────────────────
    projectSearchQuery: '',
    setProjectSearchQuery: (query) => set({ projectSearchQuery: query }),

    projectSearches: [],
    logProjectSearch: (query) => set(s => {
        if (!query.trim()) return s;
        const filtered = s.projectSearches.filter(q => q !== query);
        return { projectSearches: [query, ...filtered].slice(0, 10) };
    }),
    clearAllSearches: () => set({ projectSearchQuery: '' }),

    // ── Project Title ─────────────────────────────────────────────────────
    projectTitle: 'UNTITLED',
    setProjectTitle: (title) => set({ projectTitle: title.trim() || 'UNTITLED' }),
}));
