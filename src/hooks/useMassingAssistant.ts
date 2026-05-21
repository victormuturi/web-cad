// Hook for AI-driven massing generation
import { useState, useCallback } from 'react';
import type { MassingOption, ProgramTemplate, Space } from '../utils/massingGenerator';

interface MassingAssistantProps {
    sites: any[];
    selectedSiteId: string | null;
    siteContext: any;
    selectedTemplate: ProgramTemplate | null;
    activePrograms: Space[];
    adjacencyRequirements: any;
    currentMassing: MassingOption | null;
    setCurrentMassing: (m: MassingOption | null) => void;
}

export function useMassingAssistant({
    sites,
    selectedSiteId,
    siteContext,
    selectedTemplate,
    activePrograms,
    adjacencyRequirements
}: MassingAssistantProps) {
    const [massingOptions, setMassingOptions] = useState<MassingOption[]>([]);
    const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
    const [isGenerating, setIsGenerating] = useState(false);

    const generateSmartOptions = useCallback(async () => {
        if (!selectedSiteId || !selectedTemplate) return;

        // Don't run if already running
        if (isGenerating) return;

        setIsGenerating(true);
        console.log("[MassingAssistant] Generating smart options...");

        try {
            const site = sites.find(s => s.id === selectedSiteId);
            if (!site) throw new Error("Site not found");

            const response = await fetch('/analysis/massing/generate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    site_context: {
                        ...siteContext,
                        site_geometry: site.points,
                        site_center: site.center
                    },
                    program_data: {
                        template: selectedTemplate,
                        active_programs: activePrograms,
                        constraints: adjacencyRequirements
                    }
                })
            });

            if (response.ok) {
                const data = await response.json();
                if (data.status === 'success' && data.options) {
                    setMassingOptions(data.options);
                    // Select first one by default if none selected
                    if (data.options.length > 0 && !selectedOptionId) {
                        setSelectedOptionId(data.options[0].id);
                    }
                }
            } else {
                console.error("Failed to generate massing options");
            }
        } catch (e) {
            console.error("Error generating massing options:", e);
        } finally {
            setIsGenerating(false);
        }
    }, [selectedSiteId, selectedTemplate, isGenerating, siteContext, sites, activePrograms, adjacencyRequirements, selectedOptionId]);

    return {
        massingOptions,
        setMassingOptions,
        selectedOptionId,
        setSelectedOptionId,
        generateSmartOptions,
        isGenerating
    };
}
