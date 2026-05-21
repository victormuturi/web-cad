export type RelType = 'causal' | 'inverse' | 'reinforcing' | 'balancing' | 'proxy';

export interface NodeDef {
    id: string;
    label: string;
    /** clusterId drives color lookup in the graph renderer */
    clusterId: string;
    /** parentId is used for 3-tier hierarchy (Theme→Factor→Subfactor) */
    parentId?: string;
    tier: 2 | 3 | 4;
    baseRadius: number;
}

export interface EdgeDef {
    source: string;
    target: string;
    type: RelType;
    strength: number;
}

export interface GoalConfig {
    focus: string[];
    weights: Record<string, number>;
    path: string[];
}

export interface StimulusData {
    id: string;
    label: string;
    description: string;
    clusterColors: Record<string, string>;
    clusters: {
        id: string;
        label: string;
        color: string;
        members: string[];
    }[];
    nodes: NodeDef[];
    edges: EdgeDef[];
    designGoals: string[];
    goalConfigs: Record<string, GoalConfig>;
    dataModules: {
        nodeId: string;
        label: string;
        sources: string[];
    }[];
}
