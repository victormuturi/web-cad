
// This file contains the program data and the logic to recommend programs based on site metrics.

export interface Space {
    id: string;
    name: string;
    category: string;
    area_m2: number;
    color: string;
    count?: number;
    min_count?: number;
}

export interface ProgramTemplate {
    id: string;
    name: string;
    category: string;
    description: string;
    color: string;
    spaces: Space[];
}

const PROGRAM_DATABASE: Record<string, ProgramTemplate> = {
    "residential_luxury": {
        "id": "residential_luxury",
        "name": "Luxury Residential Tower",
        "category": "Residential",
        "color": "#3b82f6",
        "description": "High-end residential tower with premium amenities.",
        "spaces": [
            { "id": "res_lobby", "name": "Grand Lobby", "category": "Amenity", "area_m2": 200, "color": "#f59e0b", "count": 1 },
            { "id": "res_unit_1br", "name": "1-Bedroom Unit", "category": "Core", "area_m2": 75, "color": "#60a5fa", "count": 15 },
            { "id": "res_unit_2br", "name": "2-Bedroom Unit", "category": "Core", "area_m2": 110, "color": "#3b82f6", "count": 20 },
            { "id": "res_unit_3br", "name": "3-Bedroom Unit", "category": "Core", "area_m2": 150, "color": "#2563eb", "count": 10 },
            { "id": "res_pool", "name": "Pool Area", "category": "Amenity", "area_m2": 300, "color": "#06b6d4", "count": 1 },
            { "id": "res_gym", "name": "Fitness Center", "category": "Amenity", "area_m2": 150, "color": "#10b981", "count": 1 },
            { "id": "res_parking", "name": "Parking", "category": "Service", "area_m2": 800, "color": "#4b5563", "count": 1 }
        ]
    },
    "commercial_office_a": {
        "id": "commercial_office_a",
        "name": "Grade A Office HQ",
        "category": "Commercial",
        "color": "#10b981",
        "description": "Modern corporate headquarters with flexible workspaces.",
        "spaces": [
            { "id": "off_lobby", "name": "Corporate Lobby", "category": "Public", "area_m2": 300, "color": "#d97706", "count": 1 },
            { "id": "off_open", "name": "Open Workspace", "category": "Work", "area_m2": 1000, "color": "#34d399", "count": 5 },
            { "id": "off_exec", "name": "Executive Suites", "category": "Work", "area_m2": 300, "color": "#059669", "count": 2 },
            { "id": "off_cafe", "name": "Cafeteria", "category": "Amenity", "area_m2": 250, "color": "#ec4899", "count": 1 },
            { "id": "off_conf", "name": "Meeting Rooms", "category": "Meeting", "area_m2": 200, "color": "#facc15", "count": 1 }
        ]
    },
    "mixed_use_retail": {
        "id": "mixed_use_retail",
        "name": "Mixed-Use Retail & Living",
        "category": "Mixed-Use",
        "color": "#f97316",
        "description": "Vibrant mixed-use development with retail podium.",
        "spaces": [
            { "id": "mix_retail_anchor", "name": "Anchor Tenant", "category": "Retail", "area_m2": 600, "color": "#fb923c", "count": 1 },
            { "id": "mix_retail_boutique", "name": "Boutique Retail", "category": "Retail", "area_m2": 100, "color": "#fdba74", "count": 8 },
            { "id": "mix_plaza", "name": "Public Plaza", "category": "Public", "area_m2": 800, "color": "#a8a29e", "count": 1 },
            { "id": "mix_res_unit", "name": "Apartments", "category": "Residential", "area_m2": 90, "color": "#3b82f6", "count": 40 },
            { "id": "mix_parking", "name": "Parking", "category": "Service", "area_m2": 1500, "color": "#4b5563", "count": 1 }
        ]
    },
    "education_k12_school": {
        "id": "education_k12_school",
        "name": "K-12 School Campus",
        "category": "Education",
        "color": "#facc15",
        "description": "Comprehensive school with classrooms and sports facilities.",
        "spaces": [
            { "id": "edu_class", "name": "Classroom", "category": "Academic", "area_m2": 70, "color": "#fde047", "count": 25 },
            { "id": "edu_lab", "name": "Science Lab", "category": "Academic", "area_m2": 100, "color": "#eab308", "count": 4 },
            { "id": "edu_gym", "name": "Gymnasium", "category": "Athletics", "area_m2": 1000, "color": "#854d0e", "count": 1 },
            { "id": "edu_library", "name": "Library", "category": "Academic", "area_m2": 400, "color": "#ca8a04", "count": 1 }
        ]
    },
    "hospitality_luxury_hotel": {
        "id": "hospitality_luxury_hotel",
        "name": "5-Star Hotel",
        "category": "Hospitality",
        "color": "#8b5cf6",
        "description": "Luxury hotel with guest services and ballroom.",
        "spaces": [
            { "id": "hotel_room", "name": "Guest Room", "category": "Guest", "area_m2": 35, "color": "#a78bfa", "count": 120 },
            { "id": "hotel_lobby", "name": "Grand Lobby", "category": "Public", "area_m2": 400, "color": "#7c3aed", "count": 1 },
            { "id": "hotel_ballroom", "name": "Ballroom", "category": "Event", "area_m2": 800, "color": "#6d28d9", "count": 1 },
            { "id": "hotel_boh", "name": "Back of House", "category": "Service", "area_m2": 500, "color": "#4c1d95", "count": 1 }
        ]
    },
    "industrial_warehouse": {
        "id": "industrial_warehouse",
        "name": "Logistics Hub",
        "category": "Industrial",
        "color": "#64748b",
        "description": "High-bay storage and distribution center.",
        "spaces": [
            { "id": "ind_dock", "name": "Loading Docks", "category": "Logistics", "area_m2": 500, "color": "#475569", "count": 1 },
            { "id": "ind_storage", "name": "Warehouse Floor", "category": "Storage", "area_m2": 4000, "color": "#94a3b8", "count": 1 },
            { "id": "ind_office", "name": "Office", "category": "Admin", "area_m2": 200, "color": "#cbd5e1", "count": 1 }
        ]
    }
};

export function getRecommendedPrograms(siteArea: number): ProgramTemplate[] {
    // Logic based on Site Area
    if (siteArea > 15000) {
        return [
            PROGRAM_DATABASE["mixed_use_retail"], // Large Mixed Use
            PROGRAM_DATABASE["education_k12_school"], // Campus
            PROGRAM_DATABASE["industrial_warehouse"] // Logistics
        ];
    } else if (siteArea > 5000) {
        return [
            PROGRAM_DATABASE["commercial_office_a"], // Office HQ
            PROGRAM_DATABASE["residential_luxury"], // Resi Tower
            PROGRAM_DATABASE["mixed_use_retail"] // Mixed Use
        ];
    } else {
        // Small Site
        return [
            PROGRAM_DATABASE["residential_luxury"], // Slivers count
            PROGRAM_DATABASE["mixed_use_retail"], // Boutique
            PROGRAM_DATABASE["commercial_office_a"] // Small Office
        ];
    }
}
