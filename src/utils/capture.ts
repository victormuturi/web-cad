export async function captureElementAsBase64(elementId: string): Promise<string | null> {
    try {
        // Dynamic import to avoid SSR issues if used in Next.js (though we are client-side here)
        const html2canvas = (await import('html2canvas')).default;

        const element = document.getElementById(elementId);
        if (!element) {
            console.warn(`[Capture] Element with id ${elementId} not found`);
            return null;
        }

        console.log(`[Capture] Capturing element ${elementId}`);
        const canvas = await html2canvas(element, {
            useCORS: true, // Crucial for map tiles
            allowTaint: true,
            logging: false,
            scale: 0.8, // Reduce resolution slightly for payload size
            backgroundColor: '#000000', // Ensure dark background
            ignoreElements: (node) => {
                // Ignore specific UI elements if needed, e.g. floating controls
                if (node.classList && node.classList.contains('no-capture')) return true;
                return false;
            }
        });

        const dataUrl = canvas.toDataURL('image/jpeg', 0.6); // Compress to 60% quality
        console.log(`[Capture] Success. Image size: ${Math.round(dataUrl.length / 1024)}KB`);

        // Remove 'data:image/jpeg;base64,' prefix for cleaner transmission if backend expects raw base64
        // But usually providing the full data URL is safer for diverse handling
        return dataUrl;
    } catch (e) {
        console.error("[Capture] Error capturing screenshot:", e);
        return null;
    }
}
