import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Search, Plus, X, Trash2, Settings, User, Clock, FolderOpen,
    Wrench, Cpu, ArrowRight, Folder, ChevronDown, Layers, FileText,
    Activity, Plug, BookOpen, Terminal, Check, BrainCircuit, Store,
    FlaskConical, Box, MapPin
} from 'lucide-react';
import { useProjectStore } from './store/projectStore';
import { useUrbanAnalysisStore } from './store/urbanAnalysisStore';
import { UrbanAnalysisLab } from './components/UrbanAnalysisLab';

// ─── Constants ────────────────────────────────────────────────────────────────
type SidebarTab = 'recents' | 'all_projects';

const ALL_TOOLS = [
    {
        id: 'poi', label: 'POI Analytics', icon: <MapPin size={15} />, desc: 'Core Point of Interest analysis', color: '#a855f7',
        options: [
            { id: 'poi_analytics', name: 'POI Analytics', desc: 'Interactive map and dashboard for POI analysis' },
        ]
    }
];



// ─── Research environments shown at bottom of sidebar ─────────────────────────
const RESEARCH_ENVS = [
    { id: 'urban', label: 'Urban Lab', icon: <FlaskConical size={16} />, desc: 'Causal urban analysis workspace' },
];

const MODULE_LABELS: Record<string, string> = {
    'poi_analytics': 'POI Analytics'
};

// ─── Main Component ───────────────────────────────────────────────────────────
const LandingPage = () => {
    const navigate = useNavigate();
    const {
        folders, bookmarks, fetchFolders, fetchBookmarks, addFolder, removeFolder,
        projectSearchQuery: searchQuery, setProjectSearchQuery: setSearchQuery,
        projectSearches, logProjectSearch, clearAllSearches
    } = useProjectStore();

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [activeSidebarTab, setActiveSidebarTab] = useState<SidebarTab>('all_projects');
    const [activeLibraryItem, setActiveLibraryItem] = useState<string | null>(null);
    const [labOpen, setLabOpen] = useState(false);
    const [headerBreadcrumb, setHeaderBreadcrumb] = useState<any[] | null>(null);
    const [historyOpen, setHistoryOpen] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(false);

    const settingsRef = useRef<HTMLDivElement>(null);
    const searchRef = useRef<HTMLDivElement>(null);
    const { resetAll: resetUrbanAnalysis } = useUrbanAnalysisStore();

    const handleOpenLab = () => { resetUrbanAnalysis(); setLabOpen(true); };

    useEffect(() => { fetchFolders(); fetchBookmarks(); }, [fetchFolders, fetchBookmarks]);

    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) setSettingsOpen(false);
            if (searchRef.current && !searchRef.current.contains(e.target as Node)) setHistoryOpen(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, []);

    const handleOpenProject = (id: number) => navigate(`/project/${id}`);
    const handleCreateProject = async (name: string, tool_ids: string[] = []) => {
        const newFolder = await addFolder(name, 1, tool_ids);
        if (newFolder) { clearAllSearches(); navigate(`/project/${newFolder.id}`); }
        setIsModalOpen(false);
    };
    const handleResearchEnv = (id: string) => {
        if (id === 'urban') { handleOpenLab(); return; }
    };

    const filteredFolders = folders.filter(f => f.name.toLowerCase().includes(searchQuery.toLowerCase()));
    const sortedFolders = [...filteredFolders].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    return (
        <div className="datum-root">
            {/* ══ Top Bar ══ */}
            <header className="datum-topbar">
                <div className="datum-brand">
                    <span className="webcad-wordmark">WebCAD</span>

                </div>

                <div style={{ flex: 1 }} />

                <div className="datum-topbar-right">
                    {/* Search */}
                    <div ref={searchRef} style={{ position: 'relative' }}>
                        <div className="datum-search">
                            <Search size={12} color="var(--text-muted)" />
                            <input
                                className="datum-search-input"
                                placeholder="Search projects"
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                onFocus={() => setHistoryOpen(true)}
                                onKeyDown={e => {
                                    if (e.key === 'Enter') { logProjectSearch(searchQuery); setHistoryOpen(false); }
                                }}
                            />
                        </div>
                        {historyOpen && projectSearches.length > 0 && !searchQuery && (
                            <div className="datum-dropdown animate-slide-in" style={{ top: '100%', left: 0, right: 0, marginTop: 4, minWidth: 'unset' }}>
                                <div className="label-xs" style={{ padding: '7px 12px 4px' }}>RECENT</div>
                                {projectSearches.map((h, i) => (
                                    <button key={i} className="datum-dropdown-item"
                                        onClick={() => { setSearchQuery(h); setHistoryOpen(false); }}>
                                        <Clock size={10} color="var(--text-muted)" />{h}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Settings */}
                    <div ref={settingsRef} style={{ position: 'relative' }}>
                        <button className="btn-icon" title="Settings" onClick={() => setSettingsOpen(!settingsOpen)}>
                            <Settings size={14} color={settingsOpen ? 'var(--text-primary)' : 'var(--text-muted)'} />
                        </button>
                        {settingsOpen && (
                            <div className="datum-dropdown animate-slide-in" style={{ top: '100%', right: 0, marginTop: 6, minWidth: 200 }}>
                                <div className="label-xs" style={{ padding: '7px 14px 5px' }}>PREFERENCES</div>
                                {['General Settings', 'Appearance', 'Keyboard Shortcuts', 'Units & Precision'].map(item => (
                                    <button key={item} className="datum-dropdown-item" onClick={() => setSettingsOpen(false)}>{item}</button>
                                ))}
                                <div className="divider" style={{ margin: '4px 12px' }} />
                                {['License & Billing', 'Help & Documentation'].map(item => (
                                    <button key={item} className="datum-dropdown-item" onClick={() => setSettingsOpen(false)}>{item}</button>
                                ))}
                            </div>
                        )}
                    </div>

                    <button className="btn-icon" title="Profile"><User size={14} color="var(--text-muted)" /></button>
                </div>
            </header>

            <div className="datum-body">
                {/* ══ Sidebar ══ */}
                {!activeLibraryItem && (
                    <aside className="datum-sidebar">
                        {/* New project */}
                        <div style={{ paddingBottom: 8, width: '100%', display: 'flex', justifyContent: 'center' }}>
                            <button
                                className="btn-icon"
                                onClick={() => setIsModalOpen(true)}
                                title="New Project"
                                style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid rgba(255,255,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', cursor: 'pointer', color: 'var(--text-primary)' }}
                            >
                                <Plus size={14} />
                            </button>
                        </div>

                        {/* Primary nav */}
                        <nav className="datum-nav-group">
                            <NavItem label="Recents" icon={<Clock size={13} />} active={activeSidebarTab === 'recents'} onClick={() => setActiveSidebarTab('recents')} />
                            <NavItem label="All Projects" icon={<FolderOpen size={13} />} active={activeSidebarTab === 'all_projects'} onClick={() => setActiveSidebarTab('all_projects')} />
                        </nav>

                        <div style={{ flex: 1 }} />

                        {/* Research Environments */}
                        <div className="datum-nav-group">
                            <div className="label-xs" style={{ padding: '4px 0 6px', marginTop: 4, textAlign: 'center', opacity: 0.35, letterSpacing: '0.12em' }}>—</div>
                            {RESEARCH_ENVS.map(env => (
                                <NavItem
                                    key={env.id}
                                    label={env.label}
                                    icon={env.icon}
                                    active={false}
                                    onClick={() => handleResearchEnv(env.id)}
                                />
                            ))}
                        </div>


                    </aside>
                )}

                {/* ══ Main Content ══ */}
                <main className="datum-main">
                    <div className="datum-main-content luca-scroll">
                        {activeSidebarTab === 'recents' && <RecentsView folders={sortedFolders.slice(0, 8)} onOpen={handleOpenProject} />}
                        {activeSidebarTab === 'all_projects' && (
                            <AllProjectsView
                                folders={sortedFolders}
                                bookmarks={bookmarks}
                                onOpen={handleOpenProject}
                                onDelete={id => removeFolder(id)}
                            />
                        )}

                    </div>
                </main>
            </div>

            {isModalOpen && <CreateProjectModal onClose={() => setIsModalOpen(false)} onCreate={handleCreateProject} />}
            {labOpen && <UrbanAnalysisLab onClose={() => setLabOpen(false)} />}

            {/* Scoped styles */}
            <style>{`
                .datum-root {
                    width: 100vw; height: 100vh;
                    display: flex; flex-direction: column;
                    background: var(--bg-root);
                    color: var(--text-primary);
                    font-family: var(--font-sans);
                    overflow: hidden;
                }
                .datum-topbar {
                    height: var(--topbar-height);
                    display: flex; align-items: center;
                    padding: 0 var(--space-4);
                    border-bottom: 1px solid var(--border-dim);
                    flex-shrink: 0; gap: var(--space-4);
                    background: var(--bg-surface);
                }
                .datum-brand { display: flex; align-items: center; flex-shrink: 0; }
                .datum-wordmark {
                    font-family: var(--font-mono);
                    font-size: 12px; font-weight: 500;
                    letter-spacing: 0.35em;
                    color: var(--text-primary);
                }
                .datum-topbar-right { display: flex; align-items: center; flex-shrink: 0; gap: 10px; }
                .datum-search {
                    display: flex; align-items: center; gap: 8px;
                    background: var(--bg-input);
                    border: 1px solid var(--border-dim);
                    padding: 0 12px; height: 32px; width: 260px;
                }
                .datum-search-input {
                    background: transparent; border: none;
                    color: var(--text-primary); font-size: 12px;
                    font-family: var(--font-sans); outline: none; width: 100%;
                }
                .datum-search-input::placeholder { color: var(--text-disabled); }
                .datum-body { flex: 1; display: flex; overflow: hidden; }
                .datum-sidebar {
                    width: 48px;
                    border-right: 1px solid var(--border-dim);
                    padding: 10px 0;
                    display: flex; flex-direction: column;
                    flex-shrink: 0; gap: 2px;
                    background: var(--bg-surface);
                    align-items: center;
                }
                .datum-nav-group { display: flex; flex-direction: column; gap: 1px; }
                .datum-new-btn {
                    display: flex; align-items: center; justify-content: center;
                    gap: 7px; width: 100%; padding: 8px 12px;
                    border: 1px solid var(--border-bright);
                    background: transparent; color: var(--text-primary);
                    font-size: 12px; font-family: var(--font-sans);
                    font-weight: 500; cursor: pointer;
                    transition: all var(--transition-fast); letter-spacing: 0.02em;
                }
                .datum-new-btn:hover {
                    background: var(--bg-active);
                }
                .datum-main {
                    flex: 1; display: flex; flex-direction: column; overflow: hidden;
                }

                .datum-main-content {
                    flex: 1; padding: 24px 32px; overflow-y: auto;
                }
                .datum-dropdown {
                    position: absolute; z-index: 300;
                    background: var(--bg-panel-alt);
                    border: 1px solid var(--border);
                    box-shadow: var(--shadow-modal);
                    padding: 4px 0; min-width: 200px;
                }
                .datum-dropdown-item {
                    display: flex; align-items: center; gap: 8px;
                    width: 100%; padding: 8px 14px;
                    font-size: 12px; font-family: var(--font-sans);
                    color: var(--text-secondary); background: none; border: none;
                    cursor: pointer; text-align: left;
                    transition: all var(--transition-fast);
                }
                .datum-dropdown-item:hover {
                    color: var(--text-primary);
                    background: var(--bg-active);
                }
                .datum-heading {
                    font-size: 15px; font-weight: 600;
                    color: var(--text-primary); letter-spacing: -0.01em;
                }
                .datum-section-label {
                    font-family: var(--font-mono);
                    font-size: 9px; letter-spacing: 0.2em;
                    color: var(--text-muted); font-weight: 400;
                    margin-bottom: 10px;
                }
                .datum-card {
                    border: 1px solid var(--border-dim);
                    padding: 18px 20px;
                    background: var(--bg-card);
                    cursor: pointer;
                    transition: border-color var(--transition-fast), background var(--transition-fast);
                    position: relative;
                }
                .datum-card:hover {
                    border-color: var(--border);
                    background: var(--bg-card-hover);
                }
                .datum-card-grid {
                    display: grid;
                    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
                    gap: 10px;
                }
                .datum-table {
                    border: 1px solid var(--border-dim);
                }
                .datum-meta {
                    font-size: 11px;
                    color: var(--text-muted);
                    display: flex; align-items: center; gap: 4px;
                }
            `}</style>
        </div>
    );
};

/* ═══ Nav Item ═══ */
const NavItem = ({ label, active, icon, onClick }: {
    label: string; active?: boolean; icon?: React.ReactNode; onClick: () => void;
}) => (
    <button
        onClick={onClick}
        className={`nav-item${active ? ' active' : ''}`}
        title={label}
        style={{ fontSize: 12, justifyContent: 'center', padding: '8px 0' }}
    >
        {icon}
    </button>
);

/* ═══ Recents View ═══ */
const RecentsView = ({ folders, onOpen }: {
    folders: { id: number; name: string; created_at: string }[];
    onOpen: (id: number) => void;
}) => (
    <>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 20 }}>
            <span className="datum-heading">Recents</span>
        </div>
        {folders.length === 0 ? (
            <EmptyState icon={<Clock size={28} strokeWidth={1} />} label="No recent projects" />
        ) : (
            <div className="datum-table">
                {folders.map(f => (
                    <ProjectRowSimple key={f.id} name={f.name} date={getRelativeDate(f.created_at)} onClick={() => onOpen(f.id)} />
                ))}
            </div>
        )}
    </>
);

const ProjectRowSimple = ({ name, date, onClick }: { name: string; date: string; onClick: () => void }) => {
    const [hov, setHov] = useState(false);
    return (
        <div
            onClick={onClick}
            onMouseEnter={() => setHov(true)}
            onMouseLeave={() => setHov(false)}
            className="table-row"
        >
            <div style={{
                width: 30, height: 30, flexShrink: 0,
                border: '1px solid var(--border-dim)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                marginRight: 12,
            }}>
                <Folder size={12} color="var(--text-muted)" />
            </div>
            <div style={{ flex: 1, fontSize: 13, color: 'var(--text-primary)', fontWeight: 400 }}>{name}</div>
            <div className="datum-meta" style={{ marginRight: 16 }}>
                <Clock size={10} />{date}
            </div>
            <div style={{ opacity: hov ? 1 : 0, transition: 'opacity var(--transition-fast)', display: 'flex', alignItems: 'center', gap: 4 }} className="datum-meta">
                Open <ArrowRight size={10} />
            </div>
        </div>
    );
};

/* ═══ All Projects View ═══ */
const AllProjectsView = ({ folders, bookmarks, onOpen, onDelete }: {
    folders: { id: number; name: string; phase: number; created_at: string }[];
    bookmarks: { id: number; folder_id?: number | null }[];
    onOpen: (id: number) => void; onDelete: (id: number) => void;
}) => (
    <>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 20 }}>
            <span className="datum-heading">{folders.length} Projects</span>
        </div>
        {folders.length === 0 ? (
            <EmptyState icon={<Folder size={28} strokeWidth={1} />} label="No projects found" />
        ) : (
            <div className="datum-table">
                {/* Header */}
                <div className="table-header">
                    <div className="table-cell-label" style={{ flex: 1 }}>NAME</div>
                    <div className="table-cell-label" style={{ width: 70 }}>PHASE</div>
                    <div className="table-cell-label" style={{ width: 90 }}>SITES</div>
                    <div className="table-cell-label" style={{ width: 90 }}>TOOLS</div>
                    <div className="table-cell-label" style={{ width: 110 }}>MODIFIED</div>
                    <div style={{ width: 32 }} />
                </div>
                {folders.map(folder => (
                    <ProjectRow key={folder.id} folder={folder} bookmarks={bookmarks}
                        onClick={() => onOpen(folder.id)} onDelete={() => onDelete(folder.id)} />
                ))}
            </div>
        )}
    </>
);

/* ═══ Project Row ═══ */
const ProjectRow = ({ folder, bookmarks, onClick, onDelete }: {
    folder: { id: number; name: string; phase: number; created_at: string; tool_ids?: string[] };
    bookmarks: { id: number; folder_id?: number | null }[];
    onClick: () => void; onDelete: () => void;
}) => {
    const [hovered, setHovered] = useState(false);
    const [toolsOpen, setToolsOpen] = useState(false);
    const popRef = useRef<HTMLDivElement>(null);

    const enabledToolIds = new Set(folder.tool_ids || []);
    const integratedOptions = ALL_TOOLS.flatMap(t => t.options).filter(opt => enabledToolIds.has(opt.id));

    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (popRef.current && !popRef.current.contains(e.target as Node)) setToolsOpen(false);
        };
        if (toolsOpen) document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [toolsOpen]);

    return (
        <div
            onClick={onClick}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            className="table-row"
        >
            <div style={{ flex: 1, fontSize: 13, color: 'var(--text-primary)', fontWeight: 400 }}>{folder.name}</div>
            <div style={{ width: 70, fontSize: 12, color: 'var(--text-muted)' }}>P{folder.phase}</div>
            <div style={{ width: 90, fontSize: 12, color: 'var(--text-muted)' }}>
                {bookmarks.filter(b => b.folder_id === folder.id).length}
            </div>
            <div ref={popRef} style={{ width: 90, position: 'relative' }}>
                <button
                    onClick={e => { e.stopPropagation(); setToolsOpen(!toolsOpen); }}
                    style={{
                        display: 'flex', alignItems: 'center', gap: 4,
                        fontSize: 11, color: 'var(--text-muted)',
                        background: 'var(--bg-active)', border: '1px solid var(--border-dim)',
                        padding: '2px 8px', cursor: 'pointer',
                        fontFamily: 'var(--font-mono)',
                    }}
                >
                    <Wrench size={10} /> {(folder.tool_ids?.length || 0) + integratedOptions.length} <ChevronDown size={9} />
                </button>
                {toolsOpen && (
                    <div className="datum-dropdown animate-fade-up" style={{ top: '100%', left: 0, marginTop: 4, minWidth: 210 }}>
                        <div className="label-xs" style={{ padding: '6px 12px 4px' }}>FIELD TOOLS</div>
                        {folder.tool_ids?.map(tid => (
                            <div key={tid} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', fontSize: 12, color: '#a78bfa' }}>
                                <FlaskConical size={11} />
                                {MODULE_LABELS[tid] || tid}
                            </div>
                        ))}
                        {integratedOptions.length > 0 && <div className="divider" style={{ margin: '4px 12px' }} />}
                        {integratedOptions.map(opt => (
                            <div key={opt.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', fontSize: 12, color: 'var(--text-secondary)' }}>
                                <Check size={11} color="var(--status-active)" />
                                {opt.name}
                            </div>
                        ))}
                        {(!folder.tool_ids?.length && !integratedOptions.length) && (
                            <div style={{ fontSize: 11, color: 'var(--text-muted)', padding: '8px 14px' }}>None configured</div>
                        )}
                    </div>
                )}
            </div>
            <div className="datum-meta" style={{ width: 110 }}>
                <Clock size={10} />{getRelativeDate(folder.created_at)}
            </div>
            <div style={{ width: 32, display: 'flex', justifyContent: 'center' }}>
                <button
                    onClick={e => { e.stopPropagation(); onDelete(); }}
                    style={{
                        background: 'none', border: 'none', padding: 4,
                        color: 'var(--text-muted)', cursor: 'pointer',
                        opacity: hovered ? 1 : 0, transition: 'opacity var(--transition-fast)'
                    }}
                >
                    <Trash2 size={11} />
                </button>
            </div>
        </div>
    );
};

/* ═══ Create Project Modal ═══ */
const CreateProjectModal = ({ onClose, onCreate }: {
    onClose: () => void;
    onCreate: (name: string, tool_ids: string[]) => void;
}) => {
    const [name, setName] = useState('');
    const [expandedTool, setExpandedTool] = useState<string | null>(null);
    const [enabledTools, setEnabledTools] = useState<Set<string>>(new Set());

    const toggleTool = (id: string) => setEnabledTools(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
    const expandedCat = ALL_TOOLS.find(t => t.id === expandedTool);

    return (
        <div className="overlay" onClick={onClose}>
            <div className="modal" onClick={e => e.stopPropagation()} style={{ position: 'relative', width: 440, overflow: 'visible' }}>
                {/* Header */}
                <div style={{ display: 'flex', alignItems: 'center', marginBottom: 20 }}>
                    <div style={{ flex: 1 }}>
                        <div className="label-xs" style={{ marginBottom: 4 }}>NEW PROJECT</div>
                        <div style={{ fontSize: 15, fontWeight: 500, color: 'var(--text-primary)' }}>Configure workspace</div>
                    </div>
                    <button onClick={onClose} className="btn-icon"><X size={15} /></button>
                </div>

                {/* Name input */}
                <input
                    className="input"
                    placeholder="Project name"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    onKeyDown={e => {
                        if (e.key === 'Enter' && name.trim()) onCreate(name.trim(), Array.from(enabledTools));
                        if (e.key === 'Escape') onClose();
                    }}
                    autoFocus
                />

                {/* Tool toggles */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 14 }}>
                    {ALL_TOOLS.map(tool => {
                        const isExp = expandedTool === tool.id;
                        const cnt = tool.options.filter(o => enabledTools.has(o.id)).length;
                        return (
                            <button
                                key={tool.id}
                                onClick={() => setExpandedTool(isExp ? null : tool.id)}
                                style={{
                                    display: 'flex', alignItems: 'center', gap: 6,
                                    padding: isExp ? '5px 12px' : '5px 8px',
                                    border: `1px solid ${isExp ? tool.color + '40' : 'var(--border)'}`,
                                    background: isExp ? tool.color + '12' : 'transparent',
                                    color: isExp ? tool.color : 'var(--text-muted)',
                                    cursor: 'pointer', transition: 'all 0.15s',
                                    fontSize: 11, fontFamily: 'var(--font-sans)',
                                    position: 'relative',
                                }}
                            >
                                {tool.icon}
                                {isExp && <span style={{ color: tool.color, whiteSpace: 'nowrap' }}>{tool.label}</span>}
                                {!isExp && cnt > 0 && (
                                    <span style={{
                                        position: 'absolute', top: -3, right: -4,
                                        width: 13, height: 13, background: tool.color,
                                        color: '#000', fontSize: 8, fontWeight: 700,
                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    }}>{cnt}</span>
                                )}
                            </button>
                        );
                    })}
                </div>

                {/* Options area */}
                <div style={{ minHeight: 80, marginTop: 10, maxHeight: 200, overflowY: 'auto' }} className="luca-scroll">
                    {expandedCat ? (
                        <div style={{ border: `1px solid ${expandedCat.color}20`, padding: 10, marginTop: 4 }}>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8 }}>{expandedCat.desc}</div>
                            {expandedCat.options.map(opt => {
                                const on = enabledTools.has(opt.id);
                                return (
                                    <div
                                        key={opt.id}
                                        onClick={() => toggleTool(opt.id)}
                                        style={{
                                            display: 'flex', alignItems: 'center', gap: 10,
                                            padding: '9px 10px', cursor: 'pointer',
                                            background: on ? `${expandedCat.color}0a` : 'transparent',
                                            transition: 'background var(--transition-fast)',
                                        }}
                                        onMouseEnter={e => { if (!on) e.currentTarget.style.background = 'var(--bg-active)'; }}
                                        onMouseLeave={e => { if (!on) e.currentTarget.style.background = 'transparent'; }}
                                    >
                                        <div style={{
                                            width: 16, height: 16, flexShrink: 0,
                                            border: `1.5px solid ${on ? expandedCat.color : 'var(--border)'}`,
                                            background: on ? expandedCat.color : 'transparent',
                                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                                            transition: 'all 0.15s',
                                        }}>
                                            {on && <Check size={9} color="#000" strokeWidth={3} />}
                                        </div>
                                        <div style={{ flex: 1 }}>
                                            <div style={{ fontSize: 12, color: on ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{opt.name}</div>
                                            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 1 }}>{opt.desc}</div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 80, color: 'var(--text-disabled)', fontSize: 11 }}>
                            Select a tool above to configure
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--border-dim)' }}>
                    <button onClick={onClose} className="btn" style={{ border: 'none', color: 'var(--text-muted)' }}>Cancel</button>
                    <button
                        onClick={() => name.trim() && onCreate(name.trim(), Array.from(enabledTools))}
                        disabled={!name.trim()}
                        className="btn btn-primary"
                        style={{ opacity: name.trim() ? 1 : 0.35, cursor: name.trim() ? 'pointer' : 'default' }}
                    >
                        Create
                    </button>
                </div>
            </div>
        </div>
    );
};



/* ═══ Empty State ═══ */
const EmptyState = ({ icon, label }: { icon: React.ReactNode; label: string }) => (
    <div style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        justifyContent: 'center', gap: 12, padding: '80px 0',
        color: 'var(--text-disabled)',
    }}>
        {icon}
        <span style={{ fontSize: 13 }}>{label}</span>
    </div>
);

/* ═══ Helpers ═══ */
function getRelativeDate(dateStr: string): string {
    const diff = Date.now() - new Date(dateStr).getTime();
    if (diff < 60000) return 'Just now';
    const minutes = Math.floor(diff / 60000);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    const weeks = Math.floor(days / 7);
    if (weeks < 52) return `${weeks}w ago`;
    return `${Math.floor(days / 365)}y ago`;
}

export default LandingPage;
