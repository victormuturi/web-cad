import { useUIStore } from '../store/uiStore';
import { useCadStore } from '../store/store';
import { UrbanAnalysisLab } from './UrbanAnalysisLab';

export function LucaPanel() {
    const isOpen = useUIStore(s => s.panels.luca?.open);
    const { graph } = useCadStore();

    if (!isOpen) return null;
    
    // Prevent double-rendering if we are already in the lab via the /project route
    if (typeof window !== 'undefined' && window.location.pathname.includes('/project/')) {
        return null;
    }

    return (
        <UrbanAnalysisLab
            onClose={() => useUIStore.getState().togglePanel('luca')}
            lat={graph.metadata.location?.lat}
            lng={graph.metadata.location?.lng}
            city={graph.metadata.location?.address}
        />
    );
}
