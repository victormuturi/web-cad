import { useState, useEffect } from 'react';
import { useAnalysisStore } from '../../store/analysisStore';
import { useCadStore } from '../../store/store';
import { Folder, Plus, X, Check, MapPin, Trash2, ChevronDown } from 'lucide-react';

interface BookmarkModalProps {
    isOpen: boolean;
    onClose: () => void;
    initialAddress: string;
    initialLat: number;
    initialLng: number;
    initialName?: string;
    initialFolderId?: number | null;
}

export function BookmarkModal({ isOpen, onClose, initialAddress, initialLat, initialLng, initialName, initialFolderId }: BookmarkModalProps) {
    const { addBookmark, folders, addFolder, activeFolderId, clearAllSearches } = useAnalysisStore();
    const [name, setName] = useState(initialName || initialAddress.split(',')[0]);
    // Default to the active project — the one the user is currently inside
    const [selectedFolderId, setSelectedFolderId] = useState<number | null>(initialFolderId ?? activeFolderId);
    const [showProjectPicker, setShowProjectPicker] = useState(false);
    const [isCreatingFolder, setIsCreatingFolder] = useState(false);
    const [newFolderName, setNewFolderName] = useState('');

    useEffect(() => {
        if (isOpen) {
            setName(initialName || initialAddress.split(',')[0]);
            setSelectedFolderId(initialFolderId ?? activeFolderId);
            setShowProjectPicker(false);
            setIsCreatingFolder(false);
            setNewFolderName('');
        }
    }, [isOpen, initialAddress, initialName, initialFolderId, activeFolderId]);

    if (!isOpen) return null;

    const activeProject = folders.find(f => f.id === selectedFolderId);

    const handleSave = () => {
        const { selectedSiteId } = useAnalysisStore.getState();
        addBookmark({
            name,
            address: initialAddress,
            lat: initialLat,
            lng: initialLng,
            folder_id: selectedFolderId,
            site_id: selectedSiteId,
            preview_url: `https://maps.googleapis.com/maps/api/staticmap?center=${initialLat},${initialLng}&zoom=16&size=400x200&maptype=satellite&key=${import.meta.env.VITE_GOOGLE_MAPS_API_KEY}`
        });
        onClose();
    };

    const handleCreateFolder = async () => {
        if (newFolderName.trim()) {
            const newFolder = await addFolder(newFolderName.trim());
            if (newFolder) {
                clearAllSearches();
                setSelectedFolderId(newFolder.id);
            }
            setIsCreatingFolder(false);
            setNewFolderName('');
            setShowProjectPicker(false);
        }
    };

    return (
        <div style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            left: 0,
            right: 0,
            background: '#1a1a1a',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 12,
            zIndex: 9999,
            boxShadow: '0 12px 40px rgba(0,0,0,0.6)',
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 12
        }}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: '#888', letterSpacing: '0.04em' }}>SAVE LOCATION</span>
                <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#555', cursor: 'pointer', padding: 2 }}>
                    <X size={14} />
                </button>
            </div>

            {/* Name input */}
            <input
                value={name}
                onChange={e => setName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && name.trim()) handleSave(); if (e.key === 'Escape') onClose(); }}
                placeholder="Location name"
                autoFocus
                style={{
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    borderRadius: 8,
                    padding: '8px 12px',
                    color: '#eee',
                    fontSize: 13,
                    outline: 'none',
                    width: '100%',
                    boxSizing: 'border-box' as const
                }}
            />

            {/* Active project indicator — prominent, shows where it will be saved */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '7px 10px',
                    borderRadius: 8,
                    background: 'rgba(99,102,241,0.08)',
                    border: '1px solid rgba(99,102,241,0.2)',
                }}>
                    <Folder size={13} color="#a5b4fc" />
                    <span style={{ fontSize: 12, color: '#c7d2fe', fontWeight: 500, flex: 1 }}>
                        {activeProject?.name || 'No project selected'}
                    </span>
                    {/* Small "change" toggle — intentionally subtle */}
                    <button
                        onClick={() => setShowProjectPicker(!showProjectPicker)}
                        style={{
                            background: 'none', border: 'none', color: '#555',
                            cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center',
                            fontSize: 10, gap: 2
                        }}
                    >
                        <ChevronDown size={12} style={{
                            transform: showProjectPicker ? 'rotate(180deg)' : 'none',
                            transition: 'transform 0.15s'
                        }} />
                    </button>
                </div>
            </div>

            {/* Expandable project picker — hidden by default */}
            {showProjectPicker && (
                <div style={{
                    display: 'flex', flexDirection: 'column', gap: 4,
                    padding: '8px',
                    background: 'rgba(255,255,255,0.02)',
                    borderRadius: 8,
                    border: '1px solid rgba(255,255,255,0.04)',
                }}>
                    {folders.map(f => {
                        const active = selectedFolderId === f.id;
                        return (
                            <div
                                key={f.id}
                                onClick={() => { setSelectedFolderId(f.id); setShowProjectPicker(false); }}
                                style={{
                                    padding: '6px 8px',
                                    borderRadius: 6,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 8,
                                    background: active ? 'rgba(99,102,241,0.1)' : 'transparent',
                                    color: active ? '#c7d2fe' : '#888',
                                    fontSize: 12,
                                    transition: 'all 0.1s'
                                }}
                            >
                                <Folder size={12} />
                                <span style={{ flex: 1 }}>{f.name}</span>
                                {active && <Check size={12} color="#6366f1" />}
                            </div>
                        );
                    })}

                    {/* Inline create */}
                    {isCreatingFolder ? (
                        <div style={{ display: 'flex', gap: 4, padding: '4px 0' }}>
                            <input
                                value={newFolderName}
                                onChange={e => setNewFolderName(e.target.value)}
                                placeholder="New project"
                                autoFocus
                                onKeyDown={e => { if (e.key === 'Enter') handleCreateFolder(); if (e.key === 'Escape') setIsCreatingFolder(false); }}
                                style={{
                                    flex: 1, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(99,102,241,0.3)',
                                    borderRadius: 6, padding: '5px 8px', color: '#eee', fontSize: 12, outline: 'none'
                                }}
                            />
                            <button onClick={handleCreateFolder} disabled={!newFolderName.trim()} style={{
                                background: '#6366f1', border: 'none', borderRadius: 6, width: 26, height: 26,
                                display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#fff'
                            }}><Check size={11} /></button>
                        </div>
                    ) : (
                        <div
                            onClick={() => setIsCreatingFolder(true)}
                            style={{
                                padding: '6px 8px', borderRadius: 6, cursor: 'pointer',
                                display: 'flex', alignItems: 'center', gap: 8,
                                color: '#555', fontSize: 12
                            }}
                        >
                            <Plus size={12} />
                            <span>New project</span>
                        </div>
                    )}
                </div>
            )}

            {/* Save button */}
            <button
                onClick={handleSave}
                disabled={!name.trim()}
                style={{
                    width: '100%',
                    padding: '8px',
                    borderRadius: 8,
                    background: name.trim() ? '#6366f1' : 'rgba(99,102,241,0.3)',
                    border: 'none',
                    color: '#fff',
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: name.trim() ? 'pointer' : 'not-allowed',
                    transition: 'all 0.15s'
                }}
            >
                Save
            </button>
        </div>
    );
}

export function SavedLocations({ onSelect }: { onSelect: (b: any) => void }) {
    const { bookmarks, folders, removeBookmark, selectedSiteId, sites, activeFolderId } = useAnalysisStore();
    const [selectedFolderId, setSelectedFolderId] = useState<number | null>(activeFolderId);
    const [hoveredId, setHoveredId] = useState<number | null>(null);

    useEffect(() => {
        setSelectedFolderId(activeFolderId);
    }, [activeFolderId]);

    const filteredBookmarks = selectedFolderId
        ? bookmarks.filter(b => b.folder_id === selectedFolderId)
        : bookmarks;

    const activeSite = sites.find(s => s.id === selectedSiteId);
    const currentLocation = useCadStore(s => s.graph.metadata.location);

    const isBookmarkActive = (b: any) => {
        if (activeSite) {
            if (Math.abs(b.lat - activeSite.center.lat) < 0.0002 && Math.abs(b.lng - activeSite.center.lng) < 0.0002) return true;
        }
        if (currentLocation) {
            if (Math.abs(b.lat - currentLocation.lat) < 0.0002 && Math.abs(b.lng - currentLocation.lng) < 0.0002) return true;
        }
        return false;
    };

    if (bookmarks.length === 0) return null;

    return (
        <div style={{ padding: '8px 0' }}>
            {/* Project filter tabs — only show if multiple projects */}
            {folders.length > 1 && (
                <div style={{ display: 'flex', gap: 4, padding: '0 12px 8px', flexWrap: 'wrap' }}>
                    <PillButton label="All" active={selectedFolderId === null} onClick={() => setSelectedFolderId(null)} />
                    {folders.map(f => (
                        <PillButton key={f.id} label={f.name} active={selectedFolderId === f.id} onClick={() => setSelectedFolderId(f.id)} />
                    ))}
                </div>
            )}

            {/* Bookmark list */}
            <div style={{ display: 'flex', flexDirection: 'column' }}>
                {filteredBookmarks.map(b => {
                    const active = isBookmarkActive(b);
                    const hovered = hoveredId === b.id;
                    return (
                        <div
                            key={b.id}
                            onMouseDown={e => { e.preventDefault(); onSelect(b); }}
                            onMouseEnter={() => setHoveredId(b.id)}
                            onMouseLeave={() => setHoveredId(null)}
                            style={{
                                padding: '8px 12px',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 10,
                                background: active ? 'rgba(99,102,241,0.1)' : hovered ? 'rgba(255,255,255,0.04)' : 'transparent',
                                borderLeft: active ? '2px solid #6366f1' : '2px solid transparent',
                                transition: 'all 0.15s'
                            }}
                        >
                            <MapPin size={14} color={active ? '#a5b4fc' : '#555'} style={{ flexShrink: 0 }} />
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{
                                    fontSize: 13, fontWeight: 500,
                                    color: active ? '#e0e7ff' : '#ccc',
                                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'
                                }}>
                                    {b.name}
                                </div>
                                <div style={{
                                    fontSize: 11, color: '#555',
                                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'
                                }}>
                                    {b.address.split(',').slice(1, 3).join(',').trim() || b.address}
                                </div>
                            </div>
                            {hovered && (
                                <button
                                    onMouseDown={e => { e.stopPropagation(); e.preventDefault(); removeBookmark(b.id); }}
                                    style={{
                                        background: 'none', border: 'none', color: '#555',
                                        cursor: 'pointer', padding: 2, flexShrink: 0
                                    }}
                                >
                                    <Trash2 size={13} />
                                </button>
                            )}
                        </div>
                    );
                })}
            </div>

            {filteredBookmarks.length === 0 && (
                <div style={{ padding: '12px 16px', fontSize: 12, color: '#444', textAlign: 'center' }}>
                    No saved locations
                </div>
            )}
        </div>
    );
}

function PillButton({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
    return (
        <button
            onClick={onClick}
            style={{
                fontSize: 11, padding: '3px 10px', borderRadius: 6,
                border: active ? '1px solid rgba(99,102,241,0.4)' : '1px solid rgba(255,255,255,0.06)',
                background: active ? 'rgba(99,102,241,0.12)' : 'rgba(255,255,255,0.03)',
                color: active ? '#a5b4fc' : '#777',
                cursor: 'pointer', transition: 'all 0.15s'
            }}
        >
            {label}
        </button>
    );
}
